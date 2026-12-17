import { HttpService } from '@nestjs/axios';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import { AdminPortalSettings } from './admin-portal.config';
import {
  SLACK_AUTHORIZE_URL,
  SLACK_TEAM_ID_CLAIM,
  SLACK_TOKEN_URL,
  SLACK_USERINFO_URL,
} from './admin-portal.constants';

export interface SlackIdentity {
  email: string;
  name?: string;
  teamId: string;
}

/**
 * "Sign in with Slack" (OpenID Connect). The code-for-token exchange and the
 * profile lookup run server to server over HTTPS, so the answers come straight
 * from Slack and the client secret never reaches the browser.
 */
@Injectable()
export class SlackOAuthService {
  private readonly logger = new Logger(SlackOAuthService.name);

  constructor(private readonly http: HttpService) {}

  authorizeUrl(settings: AdminPortalSettings, state: string): string {
    const url = new URL(SLACK_AUTHORIZE_URL);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('client_id', settings.slackClientId);
    url.searchParams.set('redirect_uri', settings.slackRedirectUri);
    url.searchParams.set('state', state);
    // Skips Slack's workspace picker; the team is still checked on the way back.
    url.searchParams.set('team', settings.slackTeamId);
    return url.toString();
  }

  /** Exchanges Slack's one-time code for the person's verified identity. */
  async identify(
    settings: AdminPortalSettings,
    code: string,
  ): Promise<SlackIdentity> {
    const token = await this.post<{
      ok: boolean;
      access_token?: string;
      error?: string;
    }>(
      SLACK_TOKEN_URL,
      new URLSearchParams({
        code,
        client_id: settings.slackClientId,
        client_secret: settings.slackClientSecret,
        redirect_uri: settings.slackRedirectUri,
        grant_type: 'authorization_code',
      }),
    );
    if (!token.ok || !token.access_token) {
      this.logger.warn(
        `Slack token exchange refused: ${token.error ?? 'unknown'}`,
      );
      throw new UnauthorizedException('Slack did not confirm the sign-in.');
    }

    const profile = await this.get<Record<string, unknown>>(
      SLACK_USERINFO_URL,
      token.access_token,
    );
    const email =
      typeof profile.email === 'string'
        ? profile.email.trim().toLowerCase()
        : '';
    const teamId =
      typeof profile[SLACK_TEAM_ID_CLAIM] === 'string'
        ? (profile[SLACK_TEAM_ID_CLAIM] as string)
        : '';
    if (
      profile.ok !== true ||
      !email ||
      profile.email_verified !== true ||
      !teamId
    ) {
      this.logger.warn(
        `Slack profile incomplete: ${String(profile.error ?? 'missing fields')}`,
      );
      throw new UnauthorizedException('Slack did not share a verified email.');
    }
    return {
      email,
      teamId,
      name: typeof profile.name === 'string' ? profile.name : undefined,
    };
  }

  private async post<T>(url: string, body: URLSearchParams): Promise<T> {
    const response = await firstValueFrom(
      this.http.post<T>(url, body.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 10_000,
      }),
    );
    return response.data;
  }

  private async get<T>(url: string, accessToken: string): Promise<T> {
    const response = await firstValueFrom(
      this.http.get<T>(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: 10_000,
      }),
    );
    return response.data;
  }
}
