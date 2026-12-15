import { ServiceUnavailableException } from '@nestjs/common';
import { AdminPortalConfig } from './admin-portal.config';
import { TEST_ENV } from './test-env-spec';

describe('AdminPortalConfig', () => {
  const config = new AdminPortalConfig();

  it('reads complete settings, trimming the web URL and lower-casing admin emails', () => {
    const settings = config.get({ ...TEST_ENV });
    expect(settings.webUrl).toBe('https://portal.example.org/admin-app');
    expect(settings.adminEmails).toEqual([
      'boss@example.org',
      'second@example.org',
    ]);
    expect(settings.slackTeamId).toBe('T-GIGA');
  });

  it('switches the portal off without an admin email', () => {
    const env = { ...TEST_ENV };
    delete env.ADMIN_PORTAL_ADMIN_EMAILS;
    expect(config.problems(env)).toEqual(['ADMIN_PORTAL_ADMIN_EMAILS']);
    expect(() => config.get(env)).toThrow(ServiceUnavailableException);
    expect(
      config.problems({ ...TEST_ENV, ADMIN_PORTAL_ADMIN_EMAILS: ' , ' })[0],
    ).toContain('ADMIN_PORTAL_ADMIN_EMAILS');
  });

  it('switches the portal off when a setting is missing', () => {
    const env = { ...TEST_ENV, ADMIN_PORTAL_SLACK_TEAM_ID: '  ' };
    expect(config.problems(env)).toEqual(['ADMIN_PORTAL_SLACK_TEAM_ID']);
    expect(() => config.get(env)).toThrow(ServiceUnavailableException);
  });

  it('refuses a short session secret', () => {
    const env = { ...TEST_ENV, ADMIN_PORTAL_SESSION_SECRET: 'short' };
    expect(config.problems(env)[0]).toContain('ADMIN_PORTAL_SESSION_SECRET');
    expect(() => config.get(env)).toThrow(ServiceUnavailableException);
  });

  it('is off with no settings at all', () => {
    expect(config.problems({})).toHaveLength(7);
  });
});
