import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AdminPermission } from './admin-portal.constants';
import { AdminSessionService } from './admin-session.service';
import { AdminAccount, AdminUsersService } from './admin-users.service';

const ADMIN_PERMISSIONS_KEY = 'adminPortalPermissions';

/** Every listed permission is needed. No list means any active, signed-in person. */
export const RequireAdminPermissions = (...permissions: AdminPermission[]) =>
  SetMetadata(ADMIN_PERMISSIONS_KEY, permissions);

/** The signed-in person, set by AdminAuthGuard. */
export const CurrentAdmin = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AdminAccount =>
    ctx.switchToHttp().getRequest().adminAccount,
);

/**
 * Admin portal routes: needs the portal's own sign-in token (from "Sign in
 * with Slack"), an active account, and the route's permissions. Answers 401
 * when the token is missing or bad, 403 when the person may not do this.
 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: AdminSessionService,
    private readonly users: AdminUsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const [scheme, token, ...extra] = String(
      request.headers?.authorization ?? '',
    ).split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token || extra.length > 0) {
      throw new UnauthorizedException('Sign in to the admin portal.');
    }

    const { userId } = this.sessions.verify(token);
    const account = await this.users.account(userId);

    const required =
      this.reflector.getAllAndOverride<AdminPermission[]>(
        ADMIN_PERMISSIONS_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? [];
    if (
      !required.every((permission) => account.permissions.includes(permission))
    ) {
      throw new ForbiddenException('You do not have permission to do this.');
    }

    request.adminAccount = account;
    return true;
  }
}
