import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export interface AdminPortalSettings {
  slackClientId: string;
  slackClientSecret: string;
  /** Giga's Slack workspace. Sign-ins from any other workspace are refused. */
  slackTeamId: string;
  /** This backend's callback URL, exactly as registered in the Slack app. */
  slackRedirectUri: string;
  /** The portal's address, e.g. https://meter.giga.global/admin-app. */
  webUrl: string;
  /** Signs the portal's own sign-in tokens. At least 32 characters. */
  sessionSecret: string;
  /** People who always get the Admin role when they sign in. Lower case. */
  adminEmails: string[];
}

const REQUIRED = {
  slackClientId: 'ADMIN_PORTAL_SLACK_CLIENT_ID',
  slackClientSecret: 'ADMIN_PORTAL_SLACK_CLIENT_SECRET',
  slackTeamId: 'ADMIN_PORTAL_SLACK_TEAM_ID',
  slackRedirectUri: 'ADMIN_PORTAL_SLACK_REDIRECT_URI',
  webUrl: 'ADMIN_PORTAL_WEB_URL',
  sessionSecret: 'ADMIN_PORTAL_SESSION_SECRET',
  adminEmails: 'ADMIN_PORTAL_ADMIN_EMAILS',
} as const;

const MIN_SECRET_LENGTH = 32;

/**
 * Reads the admin portal settings from the environment on every call, so tests
 * and a restarted app pick up changes. When anything is missing the portal is
 * switched off: sign-in and every admin route answer 503 instead of guessing.
 */
@Injectable()
export class AdminPortalConfig {
  /** Names of required settings that are missing or too weak. Empty when ready. */
  problems(env: NodeJS.ProcessEnv = process.env): string[] {
    const missing: string[] = Object.values(REQUIRED).filter(
      (name) => !env[name]?.trim(),
    );
    const secret = env[REQUIRED.sessionSecret]?.trim();
    if (secret && secret.length < MIN_SECRET_LENGTH) {
      missing.push(
        `${REQUIRED.sessionSecret} (at least ${MIN_SECRET_LENGTH} characters)`,
      );
    }
    // Everyone else starts as a viewer, so without a listed admin nobody could
    // ever be promoted.
    if (env[REQUIRED.adminEmails]?.trim() && parseEmails(env).length === 0) {
      missing.push(`${REQUIRED.adminEmails} (at least one email)`);
    }
    return missing;
  }

  /** The settings, or a 503 when the portal is not set up on this server. */
  get(env: NodeJS.ProcessEnv = process.env): AdminPortalSettings {
    if (this.problems(env).length > 0) {
      throw new ServiceUnavailableException(
        'The admin portal is not set up on this server.',
      );
    }
    return {
      slackClientId: env[REQUIRED.slackClientId].trim(),
      slackClientSecret: env[REQUIRED.slackClientSecret].trim(),
      slackTeamId: env[REQUIRED.slackTeamId].trim(),
      slackRedirectUri: env[REQUIRED.slackRedirectUri].trim(),
      webUrl: env[REQUIRED.webUrl].trim().replace(/\/+$/, ''),
      sessionSecret: env[REQUIRED.sessionSecret].trim(),
      adminEmails: parseEmails(env),
    };
  }
}

function parseEmails(env: NodeJS.ProcessEnv): string[] {
  return (env[REQUIRED.adminEmails] ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.includes('@'));
}
