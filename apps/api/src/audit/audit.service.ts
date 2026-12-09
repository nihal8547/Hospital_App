import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

/** Writes an AuditEvent for every read or change of clinical data. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditEvent.create({ data: { ...entry, entityId: entry.entityId ?? null } });
    } catch (err) {
      // An audit failure must be visible to operators but must not leak data to the client.
      this.logger.error(`Audit write failed for ${entry.action} ${entry.entity}`, err as Error);
      throw err;
    }
  }
}
