import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ApiClientDto, ApiClientInput, OneTimeSecretDto } from '@hospital/shared';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { newSecret, sha256 } from './crypto.js';

export interface ApiClientCtx {
  id: string;
  name: string;
  scopes: string[];
}
type ClientRequest = Request & { apiClient?: ApiClientCtx };

const SCOPE_KEY = 'apiScope';
export const Scope = (scope: string) => SetMetadata(SCOPE_KEY, scope);

@Injectable()
export class ApiClientsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<ApiClientDto[]> {
    const rows = await this.prisma.apiClient.findMany({ orderBy: { createdAt: 'desc' } });
    return rows.map((c) => ({ id: c.id, name: c.name, keyPrefix: c.keyPrefix, scopes: c.scopes, active: c.active, createdAt: c.createdAt.toISOString(), lastUsedAt: c.lastUsedAt?.toISOString() ?? null }));
  }

  /** The full key is returned once; only its SHA-256 is stored. */
  async create(input: ApiClientInput): Promise<OneTimeSecretDto> {
    const key = newSecret('ck_live');
    const c = await this.prisma.apiClient.create({ data: { name: input.name, scopes: input.scopes, keyPrefix: key.slice(0, 16), keyHash: sha256(key) } });
    return { id: c.id, secret: key };
  }

  async revoke(id: string): Promise<void> {
    const r = await this.prisma.apiClient.updateMany({ where: { id }, data: { active: false } });
    if (!r.count) throw new NotFoundException();
  }
}

/** Authenticates outside systems by "Authorization: Bearer ck_live_..." or "X-API-Key". */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<ClientRequest>();
    const auth = req.headers.authorization;
    const key = auth?.startsWith('Bearer ') ? auth.slice(7) : (req.headers['x-api-key'] as string | undefined);
    if (!key || !key.startsWith('ck_live_')) throw new UnauthorizedException();
    const client = await this.prisma.apiClient.findUnique({ where: { keyHash: sha256(key) } });
    if (!client || !client.active) throw new UnauthorizedException();
    const scope = this.reflector.getAllAndOverride<string | undefined>(SCOPE_KEY, [context.getHandler(), context.getClass()]);
    if (scope && !client.scopes.includes(scope)) throw new ForbiddenException(`This key does not have the ${scope} scope.`);
    // Record use at most once a minute per key.
    if (!client.lastUsedAt || Date.now() - client.lastUsedAt.getTime() > 60_000) {
      await this.prisma.apiClient.update({ where: { id: client.id }, data: { lastUsedAt: new Date() } });
    }
    req.apiClient = { id: client.id, name: client.name, scopes: client.scopes };
    return true;
  }
}

export const CurrentClient = createParamDecorator((_: unknown, ctx: ExecutionContext): ApiClientCtx => {
  const c = ctx.switchToHttp().getRequest<ClientRequest>().apiClient;
  if (!c) throw new UnauthorizedException();
  return c;
});
