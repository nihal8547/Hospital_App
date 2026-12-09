import { Injectable, Logger } from '@nestjs/common';
import type { ClaimedNotificationDto, NotificationResultInput, WhatsappPreferenceDto } from '@hospital/shared';
import { AuditService } from '../audit/audit.service.js';
import { Prisma, type NotificationKind } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { firstName, nextSendTime, parseKeyword, renderMessage, toWhatsappNumber, type Lang, type MessageInput } from './messages.js';

const HOUR = 60 * 60 * 1000;
/** How far back a scan looks for events. Anything older is never messaged. */
export const LOOKBACK_HOURS = 48;
/** Reminders go out for visits starting within this many hours. */
export const REMINDER_HOURS = 24;
/** After this many failed sends a message is marked FAILED. */
export const MAX_ATTEMPTS = 3;
/** A claimed message is handed out again if n8n has not reported back within this time. */
const LEASE_MINUTES = 10;
/** A cancellation followed by a new booking this soon is a reschedule: only the new booking is messaged. */
const RESCHEDULE_WINDOW_MS = 10 * 60 * 1000;

interface Recipient {
  id: string;
  language: string;
  whatsappOptInAt: Date | null;
  whatsappOptOutAt: Date | null;
}

/** True when the account has WhatsApp on, and turned it on before the event happened. */
export function canMessage(a: Recipient, eventAt: Date): boolean {
  if (!a.whatsappOptInAt) return false;
  if (a.whatsappOptOutAt && a.whatsappOptOutAt >= a.whatsappOptInAt) return false;
  return a.whatsappOptInAt <= eventAt;
}

const recipientSelect = { id: true, language: true, whatsappOptInAt: true, whatsappOptOutAt: true } as const;
const optedIn = { whatsappOptInAt: { not: null } } satisfies Prisma.AccountWhereInput;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private link(path: string): string {
    const base = (process.env['APP_LINK_BASE'] ?? 'https://app.example.qa').replace(/\/$/, '');
    return `${base}${path}`;
  }

  // ---------- consent ----------

  async getPreference(accountId: string): Promise<WhatsappPreferenceDto> {
    const a = await this.prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: recipientSelect });
    const enabled = !!a.whatsappOptInAt && !(a.whatsappOptOutAt && a.whatsappOptOutAt >= a.whatsappOptInAt);
    return { enabled, optedInAt: enabled ? a.whatsappOptInAt!.toISOString() : null };
  }

  async setPreference(accountId: string, enabled: boolean, now = new Date()): Promise<WhatsappPreferenceDto> {
    await this.prisma.account.update({
      where: { id: accountId },
      data: enabled ? { whatsappOptInAt: now } : { whatsappOptOutAt: now },
    });
    if (!enabled) await this.skipPending(accountId);
    await this.audit.record({ actorId: accountId, action: enabled ? 'whatsapp-opt-in' : 'whatsapp-opt-out', entity: 'Account', entityId: accountId });
    return this.getPreference(accountId);
  }

  /** STOP / START replies arriving on the clinic WhatsApp number. */
  async handleInbound(from: string, text: string, now = new Date()): Promise<{ action: 'STOP' | 'START' | null; matched: boolean }> {
    const action = parseKeyword(text);
    if (!action) return { action: null, matched: false };
    const phone = `+${toWhatsappNumber(from)}`;
    const account = await this.prisma.account.findUnique({ where: { phone }, select: { id: true } });
    if (!account) return { action, matched: false };
    await this.setPreference(account.id, action === 'START', now);
    return { action, matched: true };
  }

  private async skipPending(accountId: string): Promise<void> {
    await this.prisma.notificationOutbox.updateMany({
      where: { accountId, status: { in: ['PENDING', 'SENDING'] } },
      data: { status: 'SKIPPED', lastError: 'Opted out' },
    });
  }

  // ---------- finding events ----------

  private async enqueue(
    account: Recipient,
    kind: NotificationKind,
    key: string,
    msg: MessageInput,
    notBefore: Date,
  ): Promise<boolean> {
    const lang: Lang = account.language === 'ar' ? 'ar' : 'en';
    try {
      await this.prisma.notificationOutbox.create({
        data: { accountId: account.id, kind, dedupeKey: `${kind}:${key}`, text: renderMessage(msg, lang), notBefore },
      });
      return true;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return false; // already queued
      throw err;
    }
  }

  /**
   * Looks for new events in the database and queues one message per event per
   * opted-in account. Safe to run often and from several places: the unique
   * (accountId, dedupeKey) index means each event is queued once. Works the same
   * whether the row was written by the app, the staff portal or an EMR import.
   */
  async scan(now = new Date()): Promise<number> {
    const since = new Date(now.getTime() - LOOKBACK_HOURS * HOUR);
    const later = nextSendTime(now);
    let queued = 0;

    // Bookings confirmed by the patient, staff or EMR.
    const booked = await this.prisma.appointment.findMany({
      where: { status: 'BOOKED', updatedAt: { gte: since }, slot: { startsAt: { gt: now } } },
      include: { slot: { include: { branch: true } }, patient: { include: { links: { include: { account: { select: recipientSelect } } } } } },
      take: 500,
    });
    for (const a of booked) {
      // Booking messages go to the account that booked, not every linked relative.
      const l = a.patient.links.find((x) => x.accountId === a.bookedById);
      if (!l || !canMessage(l.account, a.updatedAt)) continue;
      const msg = { firstName: firstName(a.patient.fullNameEn), startsAt: a.slot.startsAt, branch: a.slot.branch.nameEn, link: this.link(`/appointments/${a.id}`) };
      if (await this.enqueue(l.account, 'APPOINTMENT_CONFIRMED', a.id, { kind: 'APPOINTMENT_CONFIRMED', ...msg }, now)) queued++;
    }

    // Reminders for visits in the next 24 hours, if booked more than an hour ago.
    const upcoming = await this.prisma.appointment.findMany({
      where: {
        status: 'BOOKED',
        updatedAt: { lte: new Date(now.getTime() - HOUR) },
        slot: { startsAt: { gt: now, lte: new Date(now.getTime() + REMINDER_HOURS * HOUR) } },
      },
      include: { slot: { include: { branch: true } }, patient: { include: { links: { include: { account: { select: recipientSelect } } } } } },
      take: 500,
    });
    for (const a of upcoming) {
      const l = a.patient.links.find((x) => x.accountId === a.bookedById);
      if (!l || !canMessage(l.account, now)) continue;
      const msg = { firstName: firstName(a.patient.fullNameEn), startsAt: a.slot.startsAt, branch: a.slot.branch.nameEn, link: this.link(`/appointments/${a.id}`) };
      // Respect quiet hours, unless the visit itself is before 08:00.
      const when = a.slot.startsAt < later ? now : later;
      if (await this.enqueue(l.account, 'APPOINTMENT_REMINDER', a.id, { kind: 'APPOINTMENT_REMINDER', ...msg }, when)) queued++;
    }

    // Cancellations of real bookings (not expired holds), skipping reschedules.
    const cancelled = await this.prisma.appointment.findMany({
      where: { status: 'CANCELLED', paymentMethod: { not: null }, cancelledAt: { gte: since }, slot: { startsAt: { gt: now } } },
      include: { slot: { include: { branch: true } }, patient: { include: { links: { include: { account: { select: recipientSelect } } } } } },
      take: 500,
    });
    for (const a of cancelled) {
      const rebooked = await this.prisma.appointment.count({
        where: {
          patientId: a.patientId,
          status: 'BOOKED',
          createdAt: { gte: new Date(a.cancelledAt!.getTime() - RESCHEDULE_WINDOW_MS), lte: new Date(a.cancelledAt!.getTime() + RESCHEDULE_WINDOW_MS) },
        },
      });
      if (rebooked > 0) continue;
      const l = a.patient.links.find((x) => x.accountId === a.bookedById);
      if (!l || !canMessage(l.account, a.cancelledAt!)) continue;
      const msg = { firstName: firstName(a.patient.fullNameEn), startsAt: a.slot.startsAt, branch: a.slot.branch.nameEn, link: this.link('/book') };
      if (await this.enqueue(l.account, 'APPOINTMENT_CANCELLED', a.id, { kind: 'APPOINTMENT_CANCELLED', ...msg }, now)) queued++;
    }

    // Reports released to the patient. Unreleased reports (waiting for the doctor) are never announced.
    const reports = await this.prisma.diagnosticReport.findMany({
      where: { releasedAt: { gte: since, lte: now }, status: { not: 'ENTERED_IN_ERROR' } },
      select: { id: true, releasedAt: true, patient: { select: { id: true, fullNameEn: true, links: { where: { account: optedIn }, select: { account: { select: recipientSelect } } } } } },
      take: 500,
    });
    for (const r of reports) {
      for (const { account } of r.patient.links) {
        if (!canMessage(account, r.releasedAt!)) continue;
        const msg: MessageInput = { kind: 'REPORT_READY', firstName: firstName(r.patient.fullNameEn), link: this.link(`/results/${r.patient.id}/${r.id}`) };
        if (await this.enqueue(account, 'REPORT_READY', r.id, msg, later)) queued++;
      }
    }

    // New prescriptions.
    const rx = await this.prisma.prescription.findMany({
      where: { prescribedAt: { gte: since, lte: now } },
      select: { id: true, prescribedAt: true, patient: { select: { id: true, fullNameEn: true, links: { where: { account: optedIn }, select: { account: { select: recipientSelect } } } } } },
      take: 500,
    });
    for (const p of rx) {
      for (const { account } of p.patient.links) {
        if (!canMessage(account, p.prescribedAt)) continue;
        const msg: MessageInput = { kind: 'PRESCRIPTION_READY', firstName: firstName(p.patient.fullNameEn), link: this.link(`/medicines/${p.patient.id}`) };
        if (await this.enqueue(account, 'PRESCRIPTION_READY', p.id, msg, later)) queued++;
      }
    }

    if (queued) this.logger.log(`Queued ${queued} WhatsApp message(s)`);
    return queued;
  }

  // ---------- n8n delivery ----------

  /**
   * Scans for new events, then hands n8n up to `limit` due messages. Each one is
   * leased so two n8n runs never send the same message, and handed out again if
   * n8n never reports back.
   */
  async claim(limit: number, now = new Date()): Promise<ClaimedNotificationDto[]> {
    await this.scan(now);
    const leaseUntil = new Date(now.getTime() + LEASE_MINUTES * 60 * 1000);
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "NotificationOutbox" SET status = 'SENDING', "leaseUntil" = ${leaseUntil}, attempts = attempts + 1
      WHERE id IN (
        SELECT id FROM "NotificationOutbox"
        WHERE "notBefore" <= ${now}
          AND (status = 'PENDING' OR (status = 'SENDING' AND "leaseUntil" < ${now}))
        ORDER BY "notBefore" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id`;
    if (rows.length === 0) return [];
    const claimed = await this.prisma.notificationOutbox.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      include: { account: { select: { phone: true, ...recipientSelect } } },
      orderBy: { notBefore: 'asc' },
    });
    const out: ClaimedNotificationDto[] = [];
    for (const n of claimed) {
      // Consent can be withdrawn after a message was queued: check again right before sending.
      if (!canMessage(n.account, n.createdAt)) {
        await this.prisma.notificationOutbox.update({ where: { id: n.id }, data: { status: 'SKIPPED', lastError: 'Opted out' } });
        continue;
      }
      out.push({ id: n.id, number: toWhatsappNumber(n.account.phone), text: n.text, kind: n.kind });
    }
    return out;
  }

  async recordResult(id: string, result: NotificationResultInput, now = new Date()): Promise<{ status: string }> {
    const n = await this.prisma.notificationOutbox.findUnique({ where: { id } });
    if (!n || n.status !== 'SENDING') return { status: n?.status ?? 'NOT_FOUND' };
    if (result.ok) {
      await this.prisma.notificationOutbox.update({
        where: { id },
        data: { status: 'SENT', sentAt: now, providerId: result.providerId ?? null, leaseUntil: null, lastError: null },
      });
      await this.audit.record({ actorId: null, action: 'whatsapp-sent', entity: 'NotificationOutbox', entityId: id });
      return { status: 'SENT' };
    }
    const failed = n.attempts >= MAX_ATTEMPTS;
    // Back off 5, 10, 20 minutes between tries.
    const retryAt = new Date(now.getTime() + 5 * 60 * 1000 * 2 ** (n.attempts - 1));
    await this.prisma.notificationOutbox.update({
      where: { id },
      data: { status: failed ? 'FAILED' : 'PENDING', notBefore: failed ? n.notBefore : retryAt, leaseUntil: null, lastError: (result.error ?? 'Unknown error').slice(0, 500) },
    });
    if (failed) this.logger.warn(`WhatsApp message ${id} failed after ${n.attempts} tries`);
    return { status: failed ? 'FAILED' : 'PENDING' };
  }
}
