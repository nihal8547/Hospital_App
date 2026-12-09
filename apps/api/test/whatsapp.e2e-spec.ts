import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { SMS_SENDER, type SmsSender } from '../src/auth/sms.sender.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

class CapturingSms implements SmsSender {
  last = new Map<string, string>();
  async send(phone: string, text: string) {
    this.last.set(phone, /(\d{6})/.exec(text)![1]!);
  }
}

const KEY = 'test-integration-key-0123456789abcdef';
const unique = () => String(Math.floor(Math.random() * 1e7)).padStart(7, '0');

describe('WhatsApp automation (e2e, needs Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let notifications: NotificationsService;
  const sms = new CapturingSms();

  beforeAll(async () => {
    process.env['N8N_INTEGRATION_KEY'] = KEY;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(SMS_SENDER).useValue(sms).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationsService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(): Promise<{ token: string; phone: string }> {
    const p = `+9745${unique()}`;
    await request(app.getHttpServer()).post('/auth/otp/request').send({ phone: p }).expect(204);
    const res = await request(app.getHttpServer()).post('/auth/otp/verify').send({ phone: p, code: sms.last.get(p) }).expect(200);
    return { token: res.body.accessToken as string, phone: p };
  }

  async function createSelf(token: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/me/patients')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullNameEn: 'Mariam Test Patient', dateOfBirth: '1990-03-04', gender: 'FEMALE', relationship: 'SELF' })
      .expect(201);
    return res.body.id as string;
  }

  async function book(token: string, patientId: string): Promise<string> {
    const branch = await prisma.branch.create({ data: { nameEn: `Al Sadd ${unique()}` } });
    const doc = await prisma.practitioner.create({
      data: { licenseNumber: `W-${unique()}`, nameEn: 'Dr Test', specialty: 'Endocrinology', languages: ['en'], gender: 'MALE', branchId: branch.id },
    });
    const startsAt = new Date(Date.now() + 3 * 86_400_000);
    const slot = await prisma.slot.create({ data: { practitionerId: doc.id, branchId: branch.id, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) } });
    const auth = { Authorization: `Bearer ${token}` };
    const hold = await request(app.getHttpServer()).post('/appointments/hold').set(auth).send({ slotId: slot.id, patientId }).expect(201);
    await request(app.getHttpServer()).post(`/appointments/${hold.body.id}/confirm`).set(auth).send({ paymentMethod: 'PAY_AT_CLINIC' }).expect(200);
    return hold.body.id as string;
  }

  const claim = () => request(app.getHttpServer()).post('/internal/whatsapp/claim?limit=50').set('X-Integration-Key', KEY).expect(200);

  it('refuses n8n routes without the integration key', async () => {
    await request(app.getHttpServer()).post('/internal/whatsapp/claim').expect(401);
    await request(app.getHttpServer()).post('/internal/whatsapp/claim').set('X-Integration-Key', 'wrong').expect(401);
  });

  it('sends nothing to an account that has not opted in', async () => {
    const { token, phone } = await login();
    await book(token, await createSelf(token));
    const res = await claim();
    expect(res.body.messages.map((m: { number: string }) => m.number)).not.toContain(phone.slice(1));
  });

  it('opts in, queues a booking confirmation without clinical detail, and records the send', async () => {
    const { token, phone } = await login();
    const auth = { Authorization: `Bearer ${token}` };
    expect((await request(app.getHttpServer()).get('/me/whatsapp').set(auth).expect(200)).body.enabled).toBe(false);
    await request(app.getHttpServer()).put('/me/whatsapp').set(auth).send({ enabled: true }).expect(200);
    const apptId = await book(token, await createSelf(token));

    const res = await claim();
    const mine = res.body.messages.filter((m: { number: string }) => m.number === phone.slice(1));
    expect(mine).toHaveLength(1);
    expect(mine[0].kind).toBe('APPOINTMENT_CONFIRMED');
    expect(mine[0].text).toContain('Mariam');
    expect(mine[0].text).toContain(apptId);
    expect(mine[0].text).not.toMatch(/Endocrinology|Patient|Dr Test/);

    // A second claim does not hand out the same message while it is being sent.
    const again = await claim();
    expect(again.body.messages.map((m: { id: string }) => m.id)).not.toContain(mine[0].id);

    await request(app.getHttpServer())
      .post(`/internal/whatsapp/messages/${mine[0].id}/result`)
      .set('X-Integration-Key', KEY)
      .send({ ok: true, providerId: 'EVO123' })
      .expect(200, { status: 'SENT' });
    const row = await prisma.notificationOutbox.findUniqueOrThrow({ where: { id: mine[0].id } });
    expect(row.status).toBe('SENT');
  });

  it('retries a failed send, then gives up after three tries', async () => {
    const { token, phone } = await login();
    await request(app.getHttpServer()).put('/me/whatsapp').set('Authorization', `Bearer ${token}`).send({ enabled: true }).expect(200);
    await book(token, await createSelf(token));
    const [msg] = (await claim()).body.messages.filter((m: { number: string }) => m.number === phone.slice(1));
    const fail = () =>
      request(app.getHttpServer()).post(`/internal/whatsapp/messages/${msg.id}/result`).set('X-Integration-Key', KEY).send({ ok: false, error: 'HTTP 500' });
    expect((await fail()).body.status).toBe('PENDING');
    // Pretend the backoff has passed, twice.
    for (const expected of ['PENDING', 'FAILED']) {
      await prisma.notificationOutbox.update({ where: { id: msg.id }, data: { notBefore: new Date(Date.now() - 1000) } });
      const ids = (await claim()).body.messages.map((m: { id: string }) => m.id);
      expect(ids).toContain(msg.id);
      expect((await fail()).body.status).toBe(expected);
    }
  });

  it('announces released reports and new prescriptions to every opted-in linked account, without names of tests or drugs', async () => {
    const { token } = await login();
    await request(app.getHttpServer()).put('/me/whatsapp').set('Authorization', `Bearer ${token}`).send({ enabled: true }).expect(200);
    const patientId = await createSelf(token);
    const account = await prisma.account.findFirstOrThrow({ where: { patients: { some: { patientId } } } });
    const now = new Date(Date.now() + 1000);

    await prisma.diagnosticReport.create({ data: { patientId, title: 'HbA1c', category: 'LAB', issuedAt: now } }); // not released yet
    const released = await prisma.diagnosticReport.create({ data: { patientId, title: 'Lipid panel', category: 'LAB', issuedAt: now, releasedAt: now } });
    await prisma.prescription.create({
      data: { patientId, drugName: 'Metformin', dose: '500 mg', frequency: 'BID', prescribedBy: 'Dr Test', prescribedAt: now },
    });

    await notifications.scan(new Date(now.getTime() + 1000));
    await notifications.scan(new Date(now.getTime() + 2000)); // running twice queues nothing new
    const rows = await prisma.notificationOutbox.findMany({ where: { accountId: account.id }, orderBy: { kind: 'asc' } });
    expect(rows.map((r) => r.kind)).toEqual(['REPORT_READY', 'PRESCRIPTION_READY']);
    expect(rows.find((r) => r.kind === 'REPORT_READY')!.dedupeKey).toBe(`REPORT_READY:${released.id}`);
    for (const r of rows) expect(r.text).not.toMatch(/HbA1c|Lipid|Metformin|500 mg/);
  });

  it('turns WhatsApp off when the patient replies STOP, and skips queued messages', async () => {
    const { token, phone } = await login();
    const auth = { Authorization: `Bearer ${token}` };
    await request(app.getHttpServer()).put('/me/whatsapp').set(auth).send({ enabled: true }).expect(200);
    await book(token, await createSelf(token));
    await notifications.scan();

    const res = await request(app.getHttpServer())
      .post('/internal/whatsapp/inbound')
      .set('X-Integration-Key', KEY)
      .send({ from: phone.slice(1), text: 'STOP' })
      .expect(200);
    expect(res.body).toEqual({ action: 'STOP', matched: true });
    expect((await request(app.getHttpServer()).get('/me/whatsapp').set(auth).expect(200)).body.enabled).toBe(false);
    const ids = (await claim()).body.messages.map((m: { number: string }) => m.number);
    expect(ids).not.toContain(phone.slice(1));
    const account = await prisma.account.findUniqueOrThrow({ where: { phone } });
    const rows = await prisma.notificationOutbox.findMany({ where: { accountId: account.id } });
    expect(rows.every((r) => r.status === 'SKIPPED')).toBe(true);
  });
});
