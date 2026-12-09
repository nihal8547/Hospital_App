import { Injectable, Logger, NotFoundException, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { OneTimeSecretDto, WebhookEvent, WebhookSubscriptionDto, WebhookSubscriptionInput } from '@hospital/shared';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { decrypt, encrypt, newSecret, sign } from './crypto.js';
import { assertSafeUrl } from './url-guard.js';

const TICK_MS = 15_000;
const LEASE_MS = 60_000;
const TIMEOUT_MS = 10_000;
/** Wait before attempt n+1. After the last one the delivery is FAILED. */
const BACKOFF_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000, 6 * 3_600_000];

/** Public base URL of this API, used for links in webhook payloads. */
const apiBase = () => (process.env['PUBLIC_API_URL'] ?? 'http://localhost:3000').replace(/\/$/, '');

export interface EventRef {
  patientId: string;
  reportId?: string;
  appointmentId?: string;
}

/**
 * Outbound webhooks. A payload is a notice only (event, ids, and a link to our API);
 * the receiver fetches the data with its API key, so every read is authorised and audited.
 * Deliveries are queued in the database and retried with backoff.
 */
@Injectable()
export class WebhooksService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(WebhooksService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env['NODE_ENV'] === 'test') return;
    this.timer = setInterval(() => void this.dispatch().catch((e: Error) => this.logger.warn(e.message)), TICK_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Queues an event for every active subscription that wants it. Never throws into the caller. */
  async emit(event: WebhookEvent, ref: EventRef): Promise<void> {
    try {
      const subs = await this.prisma.webhookSubscription.findMany({ where: { active: true, events: { has: event } }, select: { id: true } });
      if (!subs.length) return;
      const links: Record<string, string> = { patient: `${apiBase()}/ext/v1/Patient/${ref.patientId}` };
      if (ref.reportId) links['report'] = `${apiBase()}/ext/v1/DiagnosticReport/${ref.reportId}`;
      if (ref.appointmentId) links['appointment'] = `${apiBase()}/ext/v1/Appointment/${ref.appointmentId}`;
      const occurredAt = new Date().toISOString();
      await this.prisma.webhookDelivery.createMany({
        data: subs.map((s) => ({ subscriptionId: s.id, event, payload: { id: randomUUID(), event, occurredAt, data: { ...ref }, links } })),
      });
    } catch (e) {
      this.logger.error(`Could not queue ${event}: ${(e as Error).message}`);
    }
  }

  /** Sends due deliveries. Claims rows with a lease so parallel instances do not double-send. */
  async dispatch(now = new Date()): Promise<number> {
    const due = await this.prisma.webhookDelivery.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: now }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
      orderBy: { nextAttemptAt: 'asc' },
      take: 25,
      select: { id: true },
    });
    let sent = 0;
    for (const { id } of due) {
      const claim = await this.prisma.webhookDelivery.updateMany({
        where: { id, status: 'PENDING', OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
        data: { leaseUntil: new Date(now.getTime() + LEASE_MS) },
      });
      if (claim.count === 1 && (await this.deliver(id))) sent += 1;
    }
    return sent;
  }

  private async deliver(id: string): Promise<boolean> {
    const d = await this.prisma.webhookDelivery.findUniqueOrThrow({ where: { id }, include: { subscription: true } });
    const body = JSON.stringify(d.payload);
    const ts = String(Math.floor(Date.now() / 1000));
    let code: number | null = null;
    let error: string | null = null;
    try {
      if (!d.subscription.active) throw new Error('Subscription is off');
      const url = await assertSafeUrl(d.subscription.url);
      const res = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'CareClinic-Webhooks/1',
          'X-Webhook-Id': d.id,
          'X-Webhook-Event': d.event,
          'X-Webhook-Timestamp': ts,
          'X-Webhook-Signature': sign(decrypt(d.subscription.secretEnc), ts, body),
        },
        body,
      });
      code = res.status;
      if (!res.ok) error = `HTTP ${res.status}`;
    } catch (e) {
      error = (e as Error).message.slice(0, 200);
    }
    const attempts = d.attempts + 1;
    if (!error) {
      await this.prisma.webhookDelivery.update({ where: { id }, data: { status: 'DELIVERED', attempts, responseCode: code, deliveredAt: new Date(), leaseUntil: null, lastError: null } });
      return true;
    }
    const wait = BACKOFF_MS[attempts - 1];
    await this.prisma.webhookDelivery.update({
      where: { id },
      data: { attempts, responseCode: code, lastError: error, leaseUntil: null, ...(wait === undefined ? { status: 'FAILED' } : { nextAttemptAt: new Date(Date.now() + wait) }) },
    });
    return false;
  }

  async list(): Promise<WebhookSubscriptionDto[]> {
    const rows = await this.prisma.webhookSubscription.findMany({
      orderBy: { createdAt: 'desc' },
      include: { deliveries: { orderBy: { createdAt: 'desc' }, take: 10 } },
    });
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      url: s.url,
      events: s.events,
      active: s.active,
      createdAt: s.createdAt.toISOString(),
      recent: s.deliveries.map((d) => ({ id: d.id, event: d.event, status: d.status, attempts: d.attempts, responseCode: d.responseCode, createdAt: d.createdAt.toISOString(), lastError: d.lastError })),
    }));
  }

  async create(input: WebhookSubscriptionInput): Promise<OneTimeSecretDto> {
    await assertSafeUrl(input.url);
    const secret = newSecret('whsec');
    const s = await this.prisma.webhookSubscription.create({ data: { name: input.name, url: input.url, events: input.events, secretEnc: encrypt(secret) } });
    return { id: s.id, secret };
  }

  async setActive(id: string, active: boolean): Promise<void> {
    const r = await this.prisma.webhookSubscription.updateMany({ where: { id }, data: { active } });
    if (!r.count) throw new NotFoundException();
  }

  async remove(id: string): Promise<void> {
    const r = await this.prisma.webhookSubscription.deleteMany({ where: { id } });
    if (!r.count) throw new NotFoundException();
  }

  /** Queues a "webhook.test" delivery to one subscription and tries it at once. */
  async test(id: string): Promise<{ delivered: boolean }> {
    const s = await this.prisma.webhookSubscription.findUnique({ where: { id } });
    if (!s) throw new NotFoundException();
    const d = await this.prisma.webhookDelivery.create({
      data: { subscriptionId: id, event: 'webhook.test', payload: { id: randomUUID(), event: 'webhook.test', occurredAt: new Date().toISOString(), data: {}, links: {} } },
    });
    await this.prisma.webhookDelivery.update({ where: { id: d.id }, data: { leaseUntil: new Date(Date.now() + LEASE_MS) } });
    return { delivered: await this.deliver(d.id) };
  }
}
