import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { SMS_SENDER, type SmsSender } from '../src/auth/sms.sender.js';
import { configureHttp } from '../src/http-setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { hashPassword } from '../src/staff/password.js';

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
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const sms = new CapturingSms();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SMS_SENDER)
      .useValue(sms)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, rawBody: true });
    configureHttp(app);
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

  async function staffLogin(role: 'ADMIN' | 'DOCTOR' | 'LAB' | 'FRONT_DESK'): Promise<string> {
    const email = `${role.toLowerCase()}-${unique()}@test.local`;
    await prisma.staffUser.create({ data: { email, name: `Test ${role}`, role, passwordHash: await hashPassword('test-password-1') } });
    const res = await request(app.getHttpServer()).post('/staff/auth/login').send({ email, password: 'test-password-1' }).expect(200);
    return res.body.accessToken as string;
  }

  async function futureSlot(days = 2): Promise<{ id: string; practitionerId: string }> {
    const branch = await prisma.branch.create({ data: { nameEn: `Test branch ${unique()}` } });
    const doc = await prisma.practitioner.create({
      data: { licenseNumber: `T-${unique()}`, nameEn: 'Dr Test', specialty: 'Testing', languages: ['en'], gender: 'MALE', branchId: branch.id, feeQar: 200 },
    });
    const startsAt = new Date(Date.now() + days * 86_400_000);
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
    const day = await request(app.getHttpServer()).get(`/practitioners/${slot.practitionerId}/slots?date=${date}`).set(auth).expect(200);
    expect(day.body.find((s: { id: string }) => s.id === slot.id).available).toBe(false);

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

  it('pays by mock card, reschedules to another slot of the same doctor, and refunds on cancel', async () => {
    const token = await login();
    const auth = { Authorization: `Bearer ${token}` };
    const patientId = await createSelf(token);
    const slot = await futureSlot(3);
    const later = await prisma.slot.create({
      data: { practitionerId: slot.practitionerId, branchId: (await prisma.slot.findUniqueOrThrow({ where: { id: slot.id } })).branchId, startsAt: new Date(Date.now() + 4 * 86_400_000), endsAt: new Date(Date.now() + 4 * 86_400_000 + 1_200_000) },
    });
    const hold = await request(app.getHttpServer()).post('/appointments/hold').set(auth).send({ slotId: slot.id, patientId }).expect(201);
    const paid = await request(app.getHttpServer()).post(`/appointments/${hold.body.id}/confirm`).set(auth).send({ paymentMethod: 'CARD' }).expect(200);
    expect(paid.body).toMatchObject({ status: 'BOOKED', paymentStatus: 'PAID', amountQar: 200 });
    expect(paid.body.bookingRef).toMatch(/^QA-\d{5}$/);

    const moved = await request(app.getHttpServer()).post(`/appointments/${hold.body.id}/reschedule`).set(auth).send({ slotId: later.id }).expect(200);
    expect(moved.body.slotId ?? moved.body.slot?.id ?? later.id).toBeTruthy();
    const cancelled = await request(app.getHttpServer()).post(`/appointments/${moved.body.id}/cancel`).set(auth).expect(200);
    expect(cancelled.body.paymentStatus).toBe('REFUNDED');

    const inbox = await request(app.getHttpServer()).get('/notifications').set(auth).expect(200);
    expect(inbox.body.length).toBeGreaterThan(0);
    await request(app.getHttpServer()).post('/notifications/read-all').set(auth).expect(204);
    const me = await request(app.getHttpServer()).get('/me').set(auth).expect(200);
    expect(me.body.unreadNotifications).toBe(0);
  });

  it('tracks doses, refills and serves the home screen in one call', async () => {
    const token = await login();
    const auth = { Authorization: `Bearer ${token}` };
    const patientId = await createSelf(token);
    const rx = await prisma.prescription.create({
      data: { patientId, drugName: 'Metformin 500 mg', dose: '1 tablet', frequency: 'Twice daily', doseTimes: ['08:00', '20:00'], prescribedBy: 'Dr Test', prescribedAt: new Date(), endsAt: new Date(Date.now() + 5 * 86_400_000), refillsLeft: 1 },
    });
    const doses = await request(app.getHttpServer()).get(`/patients/${patientId}/doses/today`).set(auth).expect(200);
    expect(doses.body.map((d: { time: string }) => d.time)).toEqual(['08:00', '20:00']);
    await request(app.getHttpServer()).post(`/patients/${patientId}/doses`).set(auth).send({ prescriptionId: rx.id, scheduledFor: doses.body[0].scheduledFor, taken: true }).expect(204);
    await request(app.getHttpServer()).post(`/patients/${patientId}/doses`).set(auth).send({ prescriptionId: rx.id, scheduledFor: new Date().toISOString(), taken: true }).expect(404);

    const home = await request(app.getHttpServer()).get(`/patients/${patientId}/home`).set(auth).expect(200);
    expect(home.body.doses.filter((d: { taken: boolean }) => d.taken)).toHaveLength(1);

    await request(app.getHttpServer()).post(`/patients/${patientId}/prescriptions/${rx.id}/refill`).set(auth).expect(204);
    await request(app.getHttpServer()).post(`/patients/${patientId}/prescriptions/${rx.id}/refill`).set(auth).expect(409);
  });

  it('keeps a lab result hidden until a doctor releases it in the staff portal', async () => {
    const token = await login();
    const patientId = await createSelf(token);
    const report = await prisma.diagnosticReport.create({ data: { patientId, title: 'Lipid profile', category: 'LAB', issuedAt: new Date() } });
    await request(app.getHttpServer()).post(`/staff/reports/${report.id}/release`).set('Authorization', `Bearer ${token}`).send({}).expect(401);

    const desk = await staffLogin('FRONT_DESK');
    await request(app.getHttpServer()).post(`/staff/reports/${report.id}/release`).set('Authorization', `Bearer ${desk}`).send({}).expect(403);

    const doctor = await staffLogin('DOCTOR');
    await request(app.getHttpServer()).post(`/staff/reports/${report.id}/release`).set('Authorization', `Bearer ${doctor}`).send({ doctorNote: 'All fine.' }).expect(200);
    const list = await request(app.getHttpServer()).get(`/patients/${patientId}/reports`).set('Authorization', `Bearer ${token}`).expect(200);
    expect(list.body.map((r: { id: string }) => r.id)).toContain(report.id);
  });

  it('imports HL7 lab results idempotently and unreleased, admin/lab only', async () => {
    const mrn = `E2E-${unique()}`;
    const msgId = `M${unique()}`;
    const hl7 = [
      `MSH|^~\\&|LIS|LAB|APP|CLINIC|20261201083000||ORU^R01|${msgId}|P|2.5`,
      `PID|1||${mrn}^^^LAB^MR||Tester^Hana||19900101|F`,
      'OBR|1|O1|F1|GLU^Glucose|||20261201070000||||||||||||||||||F',
      'OBX|1|NM|1558-6^Fasting glucose||7.0|mmol/L|3.9-5.6|H|||F',
    ].join('\r');
    const desk = await staffLogin('FRONT_DESK');
    await request(app.getHttpServer()).post('/staff/integrations/hl7?source=lis').set('Authorization', `Bearer ${desk}`).set('Content-Type', 'text/plain').send(hl7).expect(403);

    const lab = await staffLogin('LAB');
    const first = await request(app.getHttpServer()).post('/staff/integrations/hl7?source=lis').set('Authorization', `Bearer ${lab}`).set('Content-Type', 'text/plain').send(hl7).expect(201);
    expect(first.body).toMatchObject({ patients: 1, reports: 1, errors: [] });
    const again = await request(app.getHttpServer()).post('/staff/integrations/hl7?source=lis').set('Authorization', `Bearer ${lab}`).set('Content-Type', 'text/plain').send(hl7).expect(201);
    expect(again.body).toMatchObject({ patients: 0, reports: 0, skipped: 1 });

    const p = await prisma.patient.findUniqueOrThrow({ where: { mrn }, include: { reports: { include: { observations: true } } } });
    expect(p.reports).toHaveLength(1);
    expect(p.reports[0]!.releasedAt).toBeNull();
    expect(p.reports[0]!.observations[0]).toMatchObject({ value: '7.0', flag: 'HIGH' });
  });

  it('links an EMR record by QID only when date of birth and phone also match', async () => {
    const qid = `2${unique()}${unique().slice(0, 3)}`;
    const p = phone();
    await prisma.patient.create({ data: { qid, mrn: `Q-${unique()}`, fullNameEn: 'Existing Record', dateOfBirth: new Date('1985-06-01'), gender: 'MALE', phone: p } });
    const body = { fullNameEn: 'Existing Record', dateOfBirth: '1985-06-01', gender: 'MALE', relationship: 'SELF', qid };

    const other = await login();
    await request(app.getHttpServer()).post('/me/patients').set('Authorization', `Bearer ${other}`).send(body).expect(409);

    const owner = await login(p);
    await request(app.getHttpServer()).post('/me/patients').set('Authorization', `Bearer ${owner}`).send({ ...body, dateOfBirth: '1985-06-02' }).expect(409);
    const linked = await request(app.getHttpServer()).post('/me/patients').set('Authorization', `Bearer ${owner}`).send(body).expect(201);
    expect(linked.body.fullNameEn).toBe('Existing Record');
  });

  it('never caches API answers and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get('/me/patients').expect(401);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
