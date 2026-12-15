import { UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { AdminPortalConfig } from './admin-portal.config';
import { AdminSessionService } from './admin-session.service';
import { TEST_ENV, useTestEnv } from './test-env-spec';

describe('AdminSessionService', () => {
  useTestEnv();
  const sessions = new AdminSessionService(new AdminPortalConfig());

  it('round-trips a sign-in', () => {
    const token = sessions.issue({ userId: 7, email: 'a@example.org' });
    expect(sessions.verify(token)).toEqual({
      userId: 7,
      email: 'a@example.org',
    });
  });

  it('expires after eight hours', () => {
    const token = sessions.issue({ userId: 7, email: 'a@example.org' });
    const { exp, iat } = jwt.decode(token) as jwt.JwtPayload;
    expect(exp - iat).toBe(8 * 60 * 60);
  });

  it('refuses a token signed with another secret', () => {
    const forged = jwt.sign(
      { email: 'a@example.org' },
      'some-other-secret-that-is-long-enough!!',
      {
        subject: '7',
        issuer: 'giga-meter-backend',
        audience: 'giga-meter-admin-portal',
      },
    );
    expect(() => sessions.verify(forged)).toThrow(UnauthorizedException);
  });

  it('refuses an expired token', () => {
    const expired = jwt.sign(
      { email: 'a@example.org', exp: Math.floor(Date.now() / 1000) - 60 },
      TEST_ENV.ADMIN_PORTAL_SESSION_SECRET,
      {
        subject: '7',
        issuer: 'giga-meter-backend',
        audience: 'giga-meter-admin-portal',
      },
    );
    expect(() => sessions.verify(expired)).toThrow(UnauthorizedException);
  });

  it('refuses a token meant for something else', () => {
    const other = jwt.sign(
      { email: 'a@example.org' },
      TEST_ENV.ADMIN_PORTAL_SESSION_SECRET,
      {
        subject: '7',
        issuer: 'giga-meter-backend',
        audience: 'another-app',
      },
    );
    expect(() => sessions.verify(other)).toThrow(UnauthorizedException);
  });

  it('refuses an unsigned token', () => {
    const unsigned = jwt.sign({ email: 'a@example.org' }, '', {
      algorithm: 'none',
      subject: '7',
      issuer: 'giga-meter-backend',
      audience: 'giga-meter-admin-portal',
    });
    expect(() => sessions.verify(unsigned)).toThrow(UnauthorizedException);
  });

  it('refuses garbage', () => {
    expect(() => sessions.verify('not-a-token')).toThrow(UnauthorizedException);
  });
});
