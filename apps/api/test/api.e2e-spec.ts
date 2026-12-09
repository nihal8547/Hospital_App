import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { SMS_SENDER, type SmsSender } from '../src/auth/sms.sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

/** Captures OTP codes instead of sending SMS. */
class CapturingSms implements SmsSender {
  last = new Map<string, string>();
  async send(phone: string, text: string) {
    this.last.set(phone, /(\d{6})/.exec(text)![1]!);
  }
}

const unique = () => String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
const phone = () => `+9745${unique()}`;

describe('Patient API (e2e, needs Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const sms = new CapturingSms();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SMS_SENDER)
      .useValue(sms)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  async function login(p = phone()): Promise<string> {
    await request(app.getHttpServer()).post('/auth/otp/request').send({ phone: p }).expect(204);
    const res = await request(app.getHttpServer())
      .post('/auth/otp/verify')
      .send({ phone: p, code: sms.last.get(p) })
      .expect(200);
    return res.body.accessToken as string;
  }

  async function createSelf(token: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/me/patients')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullNameEn: 'Test Patient', dateOfBirth: '1988-01-02', gender: 'FEMALE', relationship: 'SELF' })
      .expect(201);
    return res.body.id as string;
  }

  async function futureSlot(): Promise<{ id: string; practitionerId: string }> {
    const branch = await prisma.branch.create({ data: { nameEn: `Test branch ${unique()}` } });
    const doc = await prisma.practitioner.create({
      data: { licenseNumber: `T-${unique()}`, nameEn: 'Dr Test', specialty: 'Testing', languages: ['en'], gender: 'MALE', branchId: branch.id },
    });
    const startsAt = new Date(Date.now() + 2 * 86_400_000);
    const slot = await prisma.slot.create({
      data: { practitionerId: doc.id, branchId: branch.id, startsAt, endsAt: new Date(startsAt.getTime() + 20 * 60_000) },
    });
    return { id: slot.id, practitionerId: doc.id };
  }

  it('rejects non-Qatar phone numbers', async () => {
    await request(app.getHttpServer()).post('/auth/otp/request').send({ phone: '+15551234567' }).expect(400);
  });

  it('logs in with OTP, rejects a wrong code and a reused code', async () => {
    const p = phone();
    await request(app.getHttpServer()).post('/auth/otp/request').send({ phone: p }).expect(204);
    const code = sms.last.get(p)!;
    const wrong = code === '000000' ? '111111' : '000000';
    await request(app.getHttpServer()).post('/auth/otp/verify').send({ phone: p, code: wrong }).expect(401);
    await request(app.getHttpServer()).post('/auth/otp/verify').send({ phone: p, code }).expect(200);
    await request(app.getHttpServer()).post('/auth/otp/verify').send({ phone: p, code }).expect(401);
  });

  it('requires a token for patient data', async () => {
    await request(app.getHttpServer()).get('/me/patients').expect(401);
  });

  it('allows only one SELF profile per account', async () => {
    const token = await login();
    await createSelf(token);
    await request(app.getHttpServer())
      .post('/me/patients')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullNameEn: 'Again', dateOfBirth: '1988-01-02', gender: 'FEMALE', relationship: 'SELF' })
      .expect(409);
  });

  it('lets exactly one of two concurrent patients hold the same slot', async () => {
    const [t1, t2] = await Promise.all([login(), login()]);
    const [p1, p2] = await Promise.all([createSelf(t1), createSelf(t2)]);
    const slot = await futureSlot();
    const results = await Promise.all([
      request(app.getHttpServer()).post('/appointments/hold').set('Authorization', `Bearer ${t1}`).send({ slotId: slot.id, patientId: p1 }),
      request(app.getHttpServer()).post('/appointments/hold').set('Authorization', `Bearer ${t2}`).send({ slotId: slot.id, patientId: p2 }),
    ]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
  });

  it('books, hides the slot, and cancels', async () => {
    const token = await login();
    const patientId = await createSelf(token);
    const slot = await futureSlot();
    const auth = { Authorization: `Bearer ${token}` };

    const hold = await request(app.getHttpServer()).post('/appointments/hold').set(auth).send({ slotId: slot.id, patientId }).expect(201);
    expect(hold.body.status).toBe('HELD');

    await request(app.getHttpServer())
      .post(`/appointments/${hold.body.id}/confirm`)
      .set(auth)
      .send({ paymentMethod: 'ONLINE' })
      .expect(400);
    const booked = await request(app.getHttpServer())
      .post(`/appointments/${hold.body.id}/confirm`)
      .set(auth)
      .send({ paymentMethod: 'PAY_AT_CLINIC', reason: 'Check-up' })
      .expect(200);
    expect(booked.body.status).toBe('BOOKED');

    const date = new Date(new Date(booked.body.startsAt).getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
    const free = await request(app.getHttpServer()).get(`/practitioners/${slot.practitionerId}/slots?date=${date}`).set(auth).expect(200);
    expect(free.body.map((s: { id: string }) => s.id)).not.toContain(slot.id);

    const list = await request(app.getHttpServer()).get('/appointments').set(auth).expect(200);
    expect(list.body.map((a: { id: string }) => a.id)).toContain(hold.body.id);

    const cancelled = await request(app.getHttpServer()).post(`/appointments/${hold.body.id}/cancel`).set(auth).expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');
  });

  it('shows only released reports, only to linked accounts, and audits reads', async () => {
    const owner = await login();
    const stranger = await login();
    const patientId = await createSelf(owner);
    const released = await prisma.diagnosticReport.create({
      data: {
        patientId, title: 'CBC', category: 'LAB', issuedAt: new Date(), releasedAt: new Date(Date.now() - 1000),
        observations: { create: [{ code: '718-7', name: 'Hemoglobin', value: '13.1', unit: 'g/dL', referenceLow: 12, referenceHigh: 15.5, flag: 'NORMAL' }] },
      },
    });
    await prisma.diagnosticReport.create({ data: { patientId, title: 'Pending', category: 'LAB', issuedAt: new Date(), releasedAt: null } });

    const list = await request(app.getHttpServer()).get(`/patients/${patientId}/reports`).set('Authorization', `Bearer ${owner}`).expect(200);
    expect(list.body.map((r: { title: string }) => r.title)).toEqual(['CBC']);

    const detail = await request(app.getHttpServer()).get(`/patients/${patientId}/reports/${released.id}`).set('Authorization', `Bearer ${owner}`).expect(200);
    expect(detail.body.observations[0].name).toBe('Hemoglobin');

    await request(app.getHttpServer()).get(`/patients/${patientId}/reports`).set('Authorization', `Bearer ${stranger}`).expect(404);

    const audits = await prisma.auditEvent.count({ where: { entity: 'DiagnosticReport', entityId: released.id, action: 'read' } });
    expect(audits).toBe(1);
  });
});
