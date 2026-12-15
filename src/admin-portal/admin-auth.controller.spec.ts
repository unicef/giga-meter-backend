import {
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AdminAuthController } from './admin-auth.controller';
import { AdminPortalConfig } from './admin-portal.config';
import { AdminSessionService } from './admin-session.service';
import { SlackOAuthService } from './slack-oauth.service';
import { useTestEnv } from './test-env-spec';

describe('AdminAuthController', () => {
  useTestEnv();
  const config = new AdminPortalConfig();
  const sessions = new AdminSessionService(config);
  const slack = new SlackOAuthService({} as any);
  const users = { signIn: jest.fn() };
  const controller = new AdminAuthController(
    config,
    slack,
    users as any,
    sessions,
  );

  const fakeResponse = () => {
    const res: Record<string, any> = {};
    res.cookie = jest.fn();
    res.clearCookie = jest.fn();
    res.redirect = jest.fn();
    return res;
  };
  const request = (cookie?: string) =>
    ({ headers: cookie ? { cookie } : {} }) as any;
  const fragmentOf = (res: Record<string, any>) => {
    const [status, location] = res.redirect.mock.calls[0];
    expect(status).toBe(302);
    expect(
      location.startsWith('https://portal.example.org/admin/auth/callback#'),
    ).toBe(true);
    return new URLSearchParams(location.split('#')[1]);
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    users.signIn.mockReset();
  });

  describe('start', () => {
    it('sends the browser to Slack and keeps the state in a short-lived cookie', () => {
      const res = fakeResponse();
      controller.start(res as any);

      const [name, state, options] = res.cookie.mock.calls[0];
      expect(name).toBe('gm_admin_oauth_state');
      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(options).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: 'lax',
        path: '/api/v1/admin-auth',
      });
      const [status, location] = res.redirect.mock.calls[0];
      expect(status).toBe(302);
      expect(new URL(location).searchParams.get('state')).toBe(state);
    });

    it('answers 503 when the portal is not set up', () => {
      delete process.env.ADMIN_PORTAL_SLACK_CLIENT_ID;
      expect(() => controller.start(fakeResponse() as any)).toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('callback', () => {
    const identity = {
      email: 'person@example.org',
      name: 'Ada',
      teamId: 'T-GIGA',
    };

    it('signs the person in and hands the portal a token in the fragment', async () => {
      jest.spyOn(slack, 'identify').mockResolvedValue(identity);
      users.signIn.mockResolvedValue({ id: 9, email: 'person@example.org' });
      const res = fakeResponse();

      await controller.callback(
        'code',
        'abc',
        undefined,
        request('other=1; gm_admin_oauth_state=abc'),
        res as any,
      );

      expect(users.signIn).toHaveBeenCalledWith(identity, [
        'boss@example.org',
        'second@example.org',
      ]);
      expect(res.clearCookie).toHaveBeenCalledWith('gm_admin_oauth_state', {
        path: '/api/v1/admin-auth',
      });
      const token = fragmentOf(res).get('token');
      expect(sessions.verify(token)).toEqual({
        userId: 9,
        email: 'person@example.org',
      });
    });

    it.each([
      ['no cookie', 'abc', undefined],
      ['a different state', 'abc', 'gm_admin_oauth_state=xyz'],
      ['no state', undefined, 'gm_admin_oauth_state=abc'],
    ])('refuses %s without asking Slack', async (_, state, cookie) => {
      const identify = jest.spyOn(slack, 'identify');
      const res = fakeResponse();
      await controller.callback(
        'code',
        state,
        undefined,
        request(cookie),
        res as any,
      );
      expect(fragmentOf(res).get('error')).toBe('expired');
      expect(identify).not.toHaveBeenCalled();
    });

    it('reports a cancelled sign-in', async () => {
      const res = fakeResponse();
      await controller.callback(
        undefined,
        'abc',
        'access_denied',
        request('gm_admin_oauth_state=abc'),
        res as any,
      );
      expect(fragmentOf(res).get('error')).toBe('cancelled');
    });

    it('refuses people from another Slack workspace', async () => {
      jest
        .spyOn(slack, 'identify')
        .mockResolvedValue({ ...identity, teamId: 'T-OTHER' });
      const res = fakeResponse();
      await controller.callback(
        'code',
        'abc',
        undefined,
        request('gm_admin_oauth_state=abc'),
        res as any,
      );
      expect(fragmentOf(res).get('error')).toBe('workspace');
      expect(users.signIn).not.toHaveBeenCalled();
    });

    it('tells people who are switched off', async () => {
      jest.spyOn(slack, 'identify').mockResolvedValue(identity);
      users.signIn.mockRejectedValue(new ForbiddenException('off'));
      const res = fakeResponse();
      await controller.callback(
        'code',
        'abc',
        undefined,
        request('gm_admin_oauth_state=abc'),
        res as any,
      );
      expect(fragmentOf(res).get('error')).toBe('switched_off');
    });

    it('reports other failures without details', async () => {
      jest
        .spyOn(slack, 'identify')
        .mockRejectedValue(new Error('network down'));
      const res = fakeResponse();
      await controller.callback(
        'code',
        'abc',
        undefined,
        request('gm_admin_oauth_state=abc'),
        res as any,
      );
      const fragment = fragmentOf(res);
      expect(fragment.get('error')).toBe('failed');
      expect(fragment.get('token')).toBeNull();
    });
  });
});
