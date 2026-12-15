import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AdminAuthGuard } from './admin-auth.guard';
import { AdminPortalConfig } from './admin-portal.config';
import { AdminSessionService } from './admin-session.service';
import { useTestEnv } from './test-env-spec';

describe('AdminAuthGuard', () => {
  useTestEnv();
  const sessions = new AdminSessionService(new AdminPortalConfig());
  const users = { account: jest.fn() };
  const reflector = { getAllAndOverride: jest.fn() } as unknown as Reflector;
  const guard = new AdminAuthGuard(reflector, sessions, users as any);

  const contextFor = (authorization?: string) => {
    const request: Record<string, any> = {
      headers: authorization ? { authorization } : {},
    };
    return {
      request,
      context: {
        switchToHttp: () => ({ getRequest: () => request }),
        getHandler: () => undefined,
        getClass: () => undefined,
      } as any,
    };
  };
  const viewer = {
    id: 7,
    email: 'v@example.org',
    isActive: true,
    role: 'Read Only',
    permissions: ['can_view_user', 'can_access_users_tab'],
  };

  beforeEach(() => {
    jest.resetAllMocks();
    users.account.mockResolvedValue(viewer);
  });

  it('lets a signed-in person through and remembers who they are', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue([
      'can_view_user',
    ]);
    const token = sessions.issue({ userId: 7, email: 'v@example.org' });
    const { context, request } = contextFor(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(users.account).toHaveBeenCalledWith(7);
    expect(request.adminAccount).toBe(viewer);
  });

  it('answers 401 without a token', async () => {
    await expect(guard.canActivate(contextFor().context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('answers 401 for a malformed header', async () => {
    await expect(
      guard.canActivate(contextFor('Token abc').context),
    ).rejects.toThrow(UnauthorizedException);
    await expect(
      guard.canActivate(contextFor('Bearer a b').context),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('answers 401 for a bad token without touching the database', async () => {
    await expect(
      guard.canActivate(contextFor('Bearer nope').context),
    ).rejects.toThrow(UnauthorizedException);
    expect(users.account).not.toHaveBeenCalled();
  });

  it('answers 403 when a permission is missing', async () => {
    (reflector.getAllAndOverride as jest.Mock).mockReturnValue([
      'can_update_user',
    ]);
    const token = sessions.issue({ userId: 7, email: 'v@example.org' });
    await expect(
      guard.canActivate(contextFor(`Bearer ${token}`).context),
    ).rejects.toThrow(ForbiddenException);
  });

  it('passes on the refusal for someone switched off', async () => {
    users.account.mockRejectedValue(new ForbiddenException('switched off'));
    const token = sessions.issue({ userId: 7, email: 'v@example.org' });
    await expect(
      guard.canActivate(contextFor(`Bearer ${token}`).context),
    ).rejects.toThrow(ForbiddenException);
  });
});
