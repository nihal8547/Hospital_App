import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { EmrConnection } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmrConnections } from './emr-connections.js';
import { mapFhirBundle } from './fhir-mapper.js';
import { ImportService, type ImportResult } from './import.service.js';

const EVERY: Record<'HOURLY' | 'DAILY', number> = { HOURLY: 3_600_000, DAILY: 86_400_000 };
const TICK_MS = 60_000;
const LOCK_MS = 10 * 60_000;
/** First sync looks back this far. */
const FIRST_SYNC_DAYS = 30;

/**
 * Scheduled pulls. Every minute, each API instance tries to claim connections that are due;
 * the claim is one conditional UPDATE, so two instances never sync the same connection.
 */
@Injectable()
export class SyncService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(SyncService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: EmrConnections,
    private readonly imports: ImportService,
  ) {}

  onModuleInit() {
    if (process.env['NODE_ENV'] === 'test' || process.env['EMR_SYNC_DISABLED'] === 'true') return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now = new Date()): Promise<void> {
    const due = await this.prisma.emrConnection.findMany({ where: { active: true, syncSchedule: { not: 'MANUAL' }, baseUrl: { not: null } } });
    for (const c of due) {
      if (c.lastSyncAt && now.getTime() - c.lastSyncAt.getTime() < EVERY[c.syncSchedule as 'HOURLY' | 'DAILY']) continue;
      await this.syncOne(c.id, undefined, now).catch((e: Error) => this.logger.warn(`Sync ${c.slug} failed: ${e.message}`));
    }
  }

  /** Pulls changes since the last successful sync. Returns null when another run holds the lock. */
  async syncOne(id: string, staffId?: string, now = new Date()): Promise<ImportResult | null> {
    const claimed = await this.prisma.emrConnection.updateMany({
      where: { id, OR: [{ syncLockedUntil: null }, { syncLockedUntil: { lt: now } }] },
      data: { syncLockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
    if (claimed.count !== 1) return null;
    const c = (await this.prisma.emrConnection.findUniqueOrThrow({ where: { id } })) as EmrConnection;
    const since = c.lastSyncAt ?? new Date(now.getTime() - FIRST_SYNC_DAYS * 86_400_000);
    try {
      const bundle = await this.connections.changesSince(c, since);
      const result = await this.imports.run(mapFhirBundle(bundle, c.slug), c.slug, 'FHIR', { staffId, trigger: 'sync', connectionId: c.id });
      await this.prisma.emrConnection.update({
        where: { id },
        data: { lastSyncAt: now, syncLockedUntil: null, lastSyncStatus: `OK: ${result.patients} patients, ${result.reports} reports, ${result.medicines} medicines` },
      });
      return result;
    } catch (e) {
      await this.prisma.emrConnection.update({ where: { id }, data: { syncLockedUntil: null, lastSyncStatus: `Failed: ${(e as Error).message}`.slice(0, 300) } });
      throw e;
    }
  }
}
