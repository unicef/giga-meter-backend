import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { AdminAuthController } from './admin-auth.controller';
import { AdminPortalConfig } from './admin-portal.config';
import { AdminSessionService } from './admin-session.service';
import { AdminSignInCodes, challengeFor } from './admin-sign-in-codes';
import { SlackOAuthService } from './slack-oauth.service';
import { useTestEnv } from './test-env-spec';

describe('AdminAuthController', () => {
  useTestEnv();
  const config = new AdminPortalConfig();
  const sessions = new AdminSessionService(config);
  const slack = new SlackOAuthService({} as any);
  const users = { signIn: jest.fn(), account: jest.fn() };

  /** A stand-in for Redis that keeps keys in a Map and honours MULTI. */
  const store = new Map<string, string>();
  const fakeRedis = {
    set: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
      return 'OK';
    }),
    multi: () => {
      const steps: Array<() => [null, unknown]> = [];
      const chain = {
        get: (key: string) => {
          steps.push(() => [null, store.get(key) ?? null]);
          return chain;
        },
        del: (key: string) => {
          steps.push(() => [null, store.delete(key) ? 1 : 0]);
          return chain;
        },
        exec: async () => steps.map((step) => step()),
      };
      return chain;
    },
  };
  const codes = new AdminSignInCodes(fakeRedis as any);
  const controller = new AdminAuthController(
    config,
    slack,
    users as any,
    sessions,
    codes,
  );

  const verifier = 'v'.repeat(43);
  const challenge = challengeFor(verifier);
  const stateCookie = (state = 'abc') =>
    `gm_admin_oauth_state=${state}.${challenge}`;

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
      location.startsWith(
        'https://portal.example.org/admin-app/auth/callback#',
      ),
    ).toBe(true);
    return new URLSearchParams(location.split('#')[1]);
  };

  beforeEach(() => {
    jest.restoreAllMocks();
    users.signIn.mockReset();
    users.account.mockReset();
    store.clear();
  });

  describe('start', () => {
    it('sends the browser to Slack and keeps the state and challenge in a short-lived cookie', () => {
      const res = fakeResponse();
      controller.start(challenge, res as any);

      const [name, value, options] = res.cookie.mock.calls[0];
      expect(name).toBe('gm_admin_oauth_state');
      const [state, keptChallenge] = value.split('.');
      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(keptChallenge).toBe(challenge);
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
      expect(() => controller.start(challenge, fakeResponse() as any)).toThrow(
        ServiceUnavailableException,
      );
    });

    it.each([undefined, '', 'short', 'x'.repeat(42) + '!'])(
      'refuses to start without a proper challenge (%p)',
      (value) => {
        const res = fakeResponse();
        expect(() => controller.start(value, res as any)).toThrow(
          BadRequestException,
        );
        expect(res.cookie).not.toHaveBeenCalled();
      },
    );
  });

  describe('callback', () => {
    const identity = {
      email: 'person@example.org',
      name: 'Ada',
      teamId: 'T-GIGA',
    };

    const signInThroughSlack = async () => {
      jest.spyOn(slack, 'identify').mockResolvedValue(identity);
      users.signIn.mockResolvedValue({ id: 9, email: 'person@example.org' });
      const res = fakeResponse();
      await controller.callback(
        'code',
        'abc',
        undefined,
        request(`other=1; ${stateCookie()}`),
        res as any,
      );
      return res;
    };

    it('signs the person in and hands the portal a one-time code, not a token', async () => {
      const res = await signInThroughSlack();

      expect(users.signIn).toHaveBeenCalledWith(identity, [
        'boss@example.org',
        'second@example.org',
      ]);
      expect(res.clearCookie).toHaveBeenCalledWith('gm_admin_oauth_state', {
        path: '/api/v1/admin-auth',
      });
      const fragment = fragmentOf(res);
      expect(fragment.get('token')).toBeNull();
      expect(fragment.get('code')).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(fakeRedis.set).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        'EX',
        60,
      );
    });

    it('swaps the code and its verifier for a session token, once', async () => {
      const code = fragmentOf(await signInThroughSlack()).get('code');
      users.account.mockResolvedValue({ id: 9, email: 'person@example.org' });

      const { token } = await controller.exchange({ code, verifier });
      expect(sessions.verify(token)).toEqual({
        userId: 9,
        email: 'person@example.org',
      });
      await expect(
        controller.exchange({ code, verifier }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('refuses a code without the right verifier, and burns it', async () => {
      const code = fragmentOf(await signInThroughSlack()).get('code');
      await expect(
        controller.exchange({ code, verifier: 'w'.repeat(43) }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(
        controller.exchange({ code, verifier }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(users.account).not.toHaveBeenCalled();
    });

    it('refuses a code made up by someone', async () => {
      await expect(
        controller.exchange({ code: 'made-up', verifier }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('still checks the person is switched on when the code is used', async () => {
      const code = fragmentOf(await signInThroughSlack()).get('code');
      users.account.mockRejectedValue(new ForbiddenException('off'));
      await expect(
        controller.exchange({ code, verifier }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it.each([
      ['no cookie', 'abc', undefined],
      ['a different state', 'abc', `gm_admin_oauth_state=xyz.${challenge}`],
      ['no state', undefined, `gm_admin_oauth_state=abc.${challenge}`],
      ['a cookie without a challenge', 'abc', 'gm_admin_oauth_state=abc'],
      [
        'a cookie that cannot be decoded',
        'abc',
        'gm_admin_oauth_state=%E0%A4%A',
      ],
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
        request(stateCookie()),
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
        request(stateCookie()),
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
        request(stateCookie()),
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
        request(stateCookie()),
        res as any,
      );
      const fragment = fragmentOf(res);
      expect(fragment.get('error')).toBe('failed');
      expect(fragment.get('token')).toBeNull();
    });
  });
});
