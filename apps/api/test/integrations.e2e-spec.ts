import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureHttp } from '../src/http-setup.js';
import { sign, verifySignature } from '../src/integrations/crypto.js';
import { SyncService } from '../src/integrations/sync.service.js';
import { WebhooksService } from '../src/integrations/webhooks.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { hashPassword } from '../src/staff/password.js';

const unique = () => String(Math.floor(Math.random() * 1e7)).padStart(7, '0');

/** A fake EMR: FHIR server with API-key auth, plus a webhook receiver. */
function fakeEmr() {
  const received: { headers: IncomingMessage['headers']; body: string }[] = [];
  const qid = `3${unique()}${unique().slice(0, 3)}`;
  const server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/hook') {
        received.push({ headers: req.headers, body });
        res.writeHead(200).end('ok');
        return;
      }
      if (req.headers['x-api-key'] !== 'emr-secret-key') {
        res.writeHead(401).end();
        return;
      }
      const send = (o: unknown) => res.writeHead(200, { 'Content-Type': 'application/fhir+json' }).end(JSON.stringify(o));
      const p = { resourceType: 'Patient', id: 'p9', identifier: [{ system: 'urn:qa:qid', value: qid }, { type: { coding: [{ code: 'MR' }] }, value: `EXT-${qid}` }], name: [{ given: ['Ali'], family: 'Test' }], birthDate: '1980-02-03', gender: 'male' };
      switch (url.pathname) {
        case '/fhir/metadata':
          return send({ resourceType: 'CapabilityStatement', fhirVersion: '4.0.1', software: { name: 'FakeEMR' } });
        case '/fhir/Patient':
          return send({ resourceType: 'Bundle', entry: [{ resource: p }] });
        case '/fhir/DiagnosticReport':
          return send({
            resourceType: 'Bundle',
            entry: [
              { resource: { resourceType: 'DiagnosticReport', id: 'r9', status: 'final', code: { text: 'Vitamin D' }, subject: { reference: 'Patient/p9' }, result: [{ reference: 'Observation/o9' }] } },
              { resource: { resourceType: 'Observation', id: 'o9', code: { coding: [{ system: 'http://loinc.org', code: '1989-3', display: 'Vitamin D' }] }, valueQuantity: { value: 18, unit: 'ng/mL' }, referenceRange: [{ low: { value: 30 }, high: { value: 100 } }], interpretation: [{ coding: [{ code: 'L' }] }] } },
              ...(url.searchParams.has('_include') ? [{ resource: p }] : []),
            ],
          });
        default:
          return send({ resourceType: 'Bundle', entry: [] });
      }
    });
  });
  return { server, received, qid };
}

describe('EMR connections, webhooks and external API (e2e, needs Postgres)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let admin: string;
  const emr = fakeEmr();
  let base: string;

  beforeAll(async () => {
    await new Promise<void>((r) => emr.server.listen(0, '127.0.0.1', r));
    base = `http://localhost:${(emr.server.address() as AddressInfo).port}`;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, rawBody: true });
    configureHttp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const email = `admin-${unique()}@test.local`;
    await prisma.staffUser.create({ data: { email, name: 'Test admin', role: 'ADMIN', passwordHash: await hashPassword('test-password-1') } });
    admin = (await request(app.getHttpServer()).post('/staff/auth/login').send({ email, password: 'test-password-1' }).expect(200)).body.accessToken;
  });

  afterAll(async () => {
    await app.close();
    emr.server.close();
  });

  const as = () => ({ Authorization: `Bearer ${admin}` });

  it('saves a connection with an encrypted secret it never returns, tests it, pulls and syncs', async () => {
    const slug = `fake-${unique()}`;
    const created = await request(app.getHttpServer())
      .post('/staff/integrations/connections')
      .set(as())
      .send({ slug, name: 'Fake EMR', baseUrl: `${base}/fhir`, authType: 'API_KEY', authHeader: 'X-API-Key', authSecret: 'emr-secret-key', inboundEnabled: true })
      .expect(201);
    const id = created.body.connection.id as string;
    expect(created.body.connection).toMatchObject({ hasSecret: true, hasWebhookSecret: true, webhookPath: `/webhooks/emr/${slug}` });
    expect(created.body.webhookSecret).toMatch(/^whsec_/);
    expect(JSON.stringify(created.body.connection)).not.toContain('emr-secret-key');
    const row = await prisma.emrConnection.findUniqueOrThrow({ where: { id } });
    expect(row.authSecretEnc).not.toContain('emr-secret-key');

    const list = await request(app.getHttpServer()).get('/staff/integrations/connections').set(as()).expect(200);
    expect(JSON.stringify(list.body)).not.toMatch(/emr-secret-key|whsec_|authSecretEnc/);

    const test = await request(app.getHttpServer()).post(`/staff/integrations/connections/${id}/test`).set(as()).expect(200);
    expect(test.body).toMatchObject({ ok: true });

    const pulled = await request(app.getHttpServer()).post(`/staff/integrations/connections/${id}/pull`).set(as()).send({ identifier: emr.qid }).expect(201);
    expect(pulled.body).toMatchObject({ patients: 1, reports: 1 });
    const synced = await request(app.getHttpServer()).post(`/staff/integrations/connections/${id}/sync`).set(as()).expect(201);
    expect(synced.body).toMatchObject({ reports: 0, skipped: 1 });
    expect((await prisma.emrConnection.findUniqueOrThrow({ where: { id } })).lastSyncStatus).toMatch(/^OK/);
    // Leaving the secret empty on edit keeps the saved one.
    await request(app.getHttpServer()).put(`/staff/integrations/connections/${id}`).set(as()).send({ slug, name: 'Fake EMR 2', baseUrl: `${base}/fhir`, authType: 'API_KEY', authHeader: 'X-API-Key', inboundEnabled: true }).expect(200);
    expect((await request(app.getHttpServer()).post(`/staff/integrations/connections/${id}/test`).set(as()).expect(200)).body.ok).toBe(true);
  });

  it('rejects private-network and plain-http URLs outside localhost', async () => {
    const r = await request(app.getHttpServer()).post('/staff/integrations/connections').set(as()).send({ slug: `bad-${unique()}`, name: 'Bad', baseUrl: 'http://169.254.169.254/fhir' }).expect(400);
    expect(r.body.message).toMatch(/https/);
    await request(app.getHttpServer()).post('/staff/integrations/connections').set(as()).send({ slug: `bad-${unique()}`, name: 'Bad', baseUrl: 'https://10.0.0.5/fhir' }).expect(400);
  });

  it('accepts signed inbound webhooks only, and rejects bad or replayed signatures', async () => {
    const slug = `push-${unique()}`;
    const { webhookSecret } = (await request(app.getHttpServer()).post('/staff/integrations/connections').set(as()).send({ slug, name: 'Pusher', inboundEnabled: true }).expect(201)).body;
    const mrn = `PUSH-${unique()}`;
    const hl7 = [`MSH|^~\\&|LIS|LAB|APP|CLINIC|20261201083000||ORU^R01|W${unique()}|P|2.5`, `PID|1||${mrn}^^^LAB^MR||Push^Test||19910101|F`, 'OBR|1|O|F|K^Potassium|||20261201070000||||||||||||||||||F', 'OBX|1|NM|2823-3^Potassium||4.1|mmol/L|3.5-5.1|N|||F'].join('\r');
    const ts = String(Math.floor(Date.now() / 1000));
    const post = (sig: string, t = ts) =>
      request(app.getHttpServer()).post(`/webhooks/emr/${slug}`).set('Content-Type', 'text/plain').set('X-Webhook-Timestamp', t).set('X-Webhook-Signature', sig).send(hl7);

    await post('sha256=deadbeef').expect(401);
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    await post(sign(webhookSecret, old, hl7), old).expect(401);
    const ok = await post(sign(webhookSecret, ts, hl7)).expect(202);
    expect(ok.body).toMatchObject({ patients: 1, reports: 1, errors: 0 });
    expect(JSON.stringify(ok.body)).not.toContain(mrn);
    await request(app.getHttpServer()).post('/webhooks/emr/no-such-source').set('Content-Type', 'text/plain').send(hl7).expect(404);

    const log = await prisma.emrImport.findFirstOrThrow({ where: { id: ok.body.importId } });
    expect(log).toMatchObject({ trigger: 'webhook', staffId: null });
  });

  it('serves released data only to API keys with the right scope, and audits reads', async () => {
    const patient = await prisma.patient.create({ data: { mrn: `X-${unique()}`, fullNameEn: 'Ext Reader', dateOfBirth: new Date('1970-01-01'), gender: 'FEMALE' } });
    const released = await prisma.diagnosticReport.create({ data: { patientId: patient.id, title: 'CBC', category: 'LAB', issuedAt: new Date(), releasedAt: new Date(), observations: { create: [{ code: '718-7', name: 'Hb', value: '12', unit: 'g/dL', flag: 'NORMAL' }] } } });
    const pending = await prisma.diagnosticReport.create({ data: { patientId: patient.id, title: 'Secret pending', category: 'LAB', issuedAt: new Date() } });

    const narrow = (await request(app.getHttpServer()).post('/staff/integrations/api-clients').set(as()).send({ name: 'Insurer', scopes: ['patients.read'] }).expect(201)).body;
    const wide = (await request(app.getHttpServer()).post('/staff/integrations/api-clients').set(as()).send({ name: 'Partner EMR', scopes: ['patients.read', 'results.read'] }).expect(201)).body;
    expect(wide.secret).toMatch(/^ck_live_/);
    const listed = await request(app.getHttpServer()).get('/staff/integrations/api-clients').set(as()).expect(200);
    expect(JSON.stringify(listed.body)).not.toContain(wide.secret);

    await request(app.getHttpServer()).get(`/ext/v1/Patient/${patient.id}`).expect(401);
    await request(app.getHttpServer()).get(`/ext/v1/DiagnosticReport/${released.id}`).set('X-API-Key', narrow.secret).expect(403);
    const search = await request(app.getHttpServer()).get(`/ext/v1/Patient?identifier=${patient.mrn}`).set('Authorization', `Bearer ${narrow.secret}`).expect(200);
    expect(search.body.entry[0].resource.id).toBe(patient.id);

    const all = await request(app.getHttpServer()).get(`/ext/v1/Patient/${patient.id}/$everything`).set('X-API-Key', wide.secret).expect(200);
    const titles = all.body.entry.filter((e: { resource: { resourceType: string } }) => e.resource.resourceType === 'DiagnosticReport').map((e: { resource: { code: { text: string } } }) => e.resource.code.text);
    expect(titles).toEqual(['CBC']);
    await request(app.getHttpServer()).get(`/ext/v1/DiagnosticReport/${pending.id}`).set('X-API-Key', wide.secret).expect(404);
    expect(await prisma.auditEvent.count({ where: { actorId: wide.id, action: 'ext.read' } })).toBe(1);

    await request(app.getHttpServer()).post(`/staff/integrations/api-clients/${wide.id}/revoke`).set(as()).expect(204);
    await request(app.getHttpServer()).get(`/ext/v1/Patient/${patient.id}`).set('X-API-Key', wide.secret).expect(401);
  });

  it('sends signed outbound webhooks with ids and links only', async () => {
    const sub = (await request(app.getHttpServer()).post('/staff/integrations/webhooks').set(as()).send({ name: 'Partner', url: `${base}/hook`, events: ['report.released'] }).expect(201)).body;
    const patient = await prisma.patient.create({ data: { fullNameEn: 'Hook Person', dateOfBirth: new Date('1990-01-01'), gender: 'MALE' } });
    const report = await prisma.diagnosticReport.create({ data: { patientId: patient.id, title: 'Very private test', category: 'LAB', issuedAt: new Date(), observations: { create: [{ code: 'x', name: 'Secret value', value: '99' }] } } });

    const email = `doc-${unique()}@test.local`;
    await prisma.staffUser.create({ data: { email, name: 'Doc', role: 'DOCTOR', passwordHash: await hashPassword('test-password-1') } });
    const doc = (await request(app.getHttpServer()).post('/staff/auth/login').send({ email, password: 'test-password-1' }).expect(200)).body.accessToken;
    await request(app.getHttpServer()).post(`/staff/reports/${report.id}/release`).set('Authorization', `Bearer ${doc}`).send({}).expect(200);

    const before = emr.received.length;
    await app.get(WebhooksService).dispatch();
    const got = emr.received.slice(before).find((r) => r.headers['x-webhook-event'] === 'report.released' && r.body.includes(report.id));
    expect(got).toBeDefined();
    expect(got!.body).not.toMatch(/Very private|Secret value|Hook Person/);
    expect(JSON.parse(got!.body).links.report).toContain(`/ext/v1/DiagnosticReport/${report.id}`);
    expect(verifySignature(sub.secret, String(got!.headers['x-webhook-timestamp']), Buffer.from(got!.body), String(got!.headers['x-webhook-signature']))).toBe(true);

    const test = await request(app.getHttpServer()).post(`/staff/integrations/webhooks/${sub.id}/test`).set(as()).expect(200);
    expect(test.body.delivered).toBe(true);
    const list = await request(app.getHttpServer()).get('/staff/integrations/webhooks').set(as()).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(sub.secret);
  });

  it('runs scheduled syncs only once even when two instances tick together', async () => {
    const slug = `sched-${unique()}`;
    const { connection } = (await request(app.getHttpServer()).post('/staff/integrations/connections').set(as()).send({ slug, name: 'Sched', baseUrl: `${base}/fhir`, authType: 'API_KEY', authHeader: 'X-API-Key', authSecret: 'emr-secret-key', syncSchedule: 'HOURLY' }).expect(201)).body;
    const sync = app.get(SyncService);
    const [a, b] = await Promise.all([sync.syncOne(connection.id), sync.syncOne(connection.id)]);
    expect([a, b].filter((x) => x === null)).toHaveLength(1);
  });
});
