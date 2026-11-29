import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Db } from '../db/db.service';

export type Role = 'client' | 'barber' | 'owner' | 'admin';
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user);
export interface AuthUser { id: number; role: Role }

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private reflector: Reflector, private db: Db) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers['authorization'] ?? '';
    if (!header.startsWith('Bearer ')) throw new UnauthorizedException();
    let payload: { sub: number; tv?: number };
    try { payload = await this.jwt.verifyAsync(header.slice(7)); } catch { throw new UnauthorizedException(); }
    // read role/status from the database so a suspended or re-roled user is effective immediately
    const u = await this.db.one('SELECT id, role, status, token_version FROM users WHERE id=$1', [payload.sub]);
    if (!u || u.status !== 'active' || (payload.tv ?? 0) !== u.token_version) throw new UnauthorizedException();
    req.user = { id: Number(u.id), role: u.role } as AuthUser;
    const roles = this.reflector.getAllAndOverride<Role[]>('roles', [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length && !roles.includes(u.role)) throw new ForbiddenException();
    return true;
  }
}
