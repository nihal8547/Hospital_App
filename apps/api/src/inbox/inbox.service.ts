import { Injectable } from '@nestjs/common';
import type { NotificationDto, NotificationKind } from '@hospital/shared';
import { PrismaService } from '../prisma/prisma.service.js';

export interface NewNotification {
  kind: NotificationKind;
  title: string;
  body: string;
  link?: string;
  patientId?: string;
}

@Injectable()
export class InboxService {
  constructor(private readonly prisma: PrismaService) {}

  async notifyAccount(accountId: string, n: NewNotification): Promise<void> {
    await this.prisma.notification.create({ data: { accountId, ...n } });
    // Push delivery (FCM/APNs via Expo) goes here later. Push text must carry no health details.
  }

  /** Notify every account linked to a patient (the patient and family managers). */
  async notifyPatient(patientId: string, n: NewNotification): Promise<void> {
    const links = await this.prisma.patientLink.findMany({ where: { patientId }, select: { accountId: true } });
    if (links.length === 0) return;
    await this.prisma.notification.createMany({
      data: links.map((l) => ({ accountId: l.accountId, patientId, ...n })),
    });
  }

  async list(accountId: string): Promise<NotificationDto[]> {
    const rows = await this.prisma.notification.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      body: r.body,
      link: r.link,
      read: r.readAt !== null,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  unreadCount(accountId: string): Promise<number> {
    return this.prisma.notification.count({ where: { accountId, readAt: null } });
  }

  async markRead(accountId: string, id?: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { accountId, readAt: null, ...(id ? { id } : {}) },
      data: { readAt: new Date() },
    });
  }
}
