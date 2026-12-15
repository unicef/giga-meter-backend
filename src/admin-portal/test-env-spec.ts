/** Shared settings for the admin portal tests. Named *-spec.ts so the app build skips it. */
export const TEST_ENV = {
  ADMIN_PORTAL_SLACK_CLIENT_ID: 'client-id',
  ADMIN_PORTAL_SLACK_CLIENT_SECRET: 'client-secret',
  ADMIN_PORTAL_SLACK_TEAM_ID: 'T-GIGA',
  ADMIN_PORTAL_SLACK_REDIRECT_URI:
    'https://api.example.org/api/v1/admin-auth/slack/callback',
  ADMIN_PORTAL_WEB_URL: 'https://portal.example.org/admin-app/',
  ADMIN_PORTAL_SESSION_SECRET: 'a-test-secret-that-is-at-least-32-characters',
  ADMIN_PORTAL_ADMIN_EMAILS: 'Boss@Example.org, second@example.org',
};

/** Puts TEST_ENV into process.env for the test and restores it afterwards. */
export function useTestEnv(): void {
  const saved: Record<string, string | undefined> = {};
  beforeEach(() => {
    for (const [key, value] of Object.entries(TEST_ENV)) {
      saved[key] = process.env[key];
      process.env[key] = value;
    }
  });
  afterEach(() => {
    for (const key of Object.keys(TEST_ENV)) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });
}
