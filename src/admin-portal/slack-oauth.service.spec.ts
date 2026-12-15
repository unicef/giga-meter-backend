import { UnauthorizedException } from '@nestjs/common';
import { of } from 'rxjs';
import { AdminPortalConfig } from './admin-portal.config';
import { SlackOAuthService } from './slack-oauth.service';
import { TEST_ENV } from './test-env-spec';

describe('SlackOAuthService', () => {
  const settings = new AdminPortalConfig().get({ ...TEST_ENV });
  const http = { post: jest.fn(), get: jest.fn() };
  const slack = new SlackOAuthService(http as any);

  const profile = (overrides: Record<string, unknown> = {}) => ({
    ok: true,
    email: 'Person@Example.org',
    email_verified: true,
    name: 'Ada Lovelace',
    'https://slack.com/team_id': 'T-GIGA',
    ...overrides,
  });

  beforeEach(() => jest.resetAllMocks());

  it('builds the Slack sign-in link for the Giga workspace', () => {
    const url = new URL(slack.authorizeUrl(settings, 'the-state'));
    expect(url.origin + url.pathname).toBe(
      'https://slack.com/openid/connect/authorize',
    );
    expect(url.searchParams.get('client_id')).toBe('client-id');
    expect(url.searchParams.get('redirect_uri')).toBe(
      TEST_ENV.ADMIN_PORTAL_SLACK_REDIRECT_URI,
    );
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('state')).toBe('the-state');
    expect(url.searchParams.get('team')).toBe('T-GIGA');
  });

  it('exchanges the code and returns the verified identity', async () => {
    http.post.mockReturnValue(of({ data: { ok: true, access_token: 'xoxp' } }));
    http.get.mockReturnValue(of({ data: profile() }));

    await expect(slack.identify(settings, 'the-code')).resolves.toEqual({
      email: 'person@example.org',
      name: 'Ada Lovelace',
      teamId: 'T-GIGA',
    });
    const [, body] = http.post.mock.calls[0];
    expect(new URLSearchParams(body).get('client_secret')).toBe(
      'client-secret',
    );
    expect(new URLSearchParams(body).get('code')).toBe('the-code');
    expect(http.get.mock.calls[0][1].headers.Authorization).toBe('Bearer xoxp');
  });

  it('refuses when Slack rejects the code', async () => {
    http.post.mockReturnValue(
      of({ data: { ok: false, error: 'invalid_code' } }),
    );
    await expect(slack.identify(settings, 'bad')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(http.get).not.toHaveBeenCalled();
  });

  it.each([
    ['an unverified email', { email_verified: false }],
    ['no email', { email: undefined }],
    ['no workspace', { 'https://slack.com/team_id': undefined }],
    ['a failed lookup', { ok: false }],
  ])('refuses %s', async (_, overrides) => {
    http.post.mockReturnValue(of({ data: { ok: true, access_token: 'xoxp' } }));
    http.get.mockReturnValue(of({ data: profile(overrides) }));
    await expect(slack.identify(settings, 'code')).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
