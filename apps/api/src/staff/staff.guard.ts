import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { StaffRole } from '@hospital/shared';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';

export interface StaffUserCtx {
  id: string;
  name: string;
  role: StaffRole;
  practitionerId: string | null;
}

type StaffRequest = Request & { staff?: StaffUserCtx };

const ROLES_KEY = 'staffRoles';
/** Roles allowed on a route. ADMIN is always allowed. */
export const Roles = (...roles: StaffRole[]) => SetMetadata(ROLES_KEY, roles);

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<StaffRequest>();
    const [type, token] = req.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();
    let sub: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; typ: string }>(token);
      if (payload.typ !== 'staff') throw new Error('wrong token type');
      sub = payload.sub;
    } catch {
      throw new UnauthorizedException();
    }
    // Look the user up on every request so a deactivated account stops working at once.
    const user = await this.prisma.staffUser.findUnique({ where: { id: sub } });
    if (!user || !user.active) throw new UnauthorizedException();
    const roles = this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (roles && user.role !== 'ADMIN' && !roles.includes(user.role)) throw new ForbiddenException('Your role cannot do this.');
    req.staff = { id: user.id, name: user.name, role: user.role, practitionerId: user.practitionerId };
    return true;
  }
}

export const CurrentStaff = createParamDecorator((_: unknown, ctx: ExecutionContext): StaffUserCtx => {
  const staff = ctx.switchToHttp().getRequest<StaffRequest>().staff;
  if (!staff) throw new UnauthorizedException();
  return staff;
});
