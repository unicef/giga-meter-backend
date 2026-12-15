import {
  Controller,
  Get,
  HttpException,
  Logger,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { randomBytes, timingSafeEqual } from 'crypto';
import { Request, Response } from 'express';
import { Public } from '../common/public.decorator';
import { AdminAuthGuard, CurrentAdmin } from './admin-auth.guard';
import { AdminPortalConfig } from './admin-portal.config';
import {
  ADMIN_AUTH_PATH,
  ADMIN_OAUTH_STATE_COOKIE,
  ADMIN_OAUTH_STATE_TTL_SECONDS,
} from './admin-portal.constants';
import { AdminSessionService } from './admin-session.service';
import { AdminAccountDto } from './admin-users.dto';
import {
  AdminAccount,
  AdminUsersService,
  toAccountDto,
} from './admin-users.service';
import { SlackOAuthService } from './slack-oauth.service';

/**
 * Sign in with Slack for the admin portal.
 *
 * 1. The portal sends the browser to /slack/start.
 * 2. We send it on to Slack with a random `state`, also kept in a short-lived
 *    cookie so only this browser can finish the sign-in.
 * 3. Slack sends it back to /slack/callback. We check the state, ask Slack who
 *    the person is, check they are in Giga's workspace, record the sign-in and
 *    send the browser back to the portal with our own token in the URL fragment
 *    (fragments are not sent to servers, so the token stays out of logs).
 *
 * @Public() skips the app API-key guards: these routes have their own checks.
 */
@Public()
@ApiExcludeController()
@Controller('api/v1/admin-auth')
export class AdminAuthController {
  private readonly logger = new Logger(AdminAuthController.name);

  constructor(
    private readonly config: AdminPortalConfig,
    private readonly slack: SlackOAuthService,
    private readonly users: AdminUsersService,
    private readonly sessions: AdminSessionService,
  ) {}

  @Get('slack/start')
  start(@Res() res: Response): void {
    const settings = this.config.get();
    const state = randomBytes(32).toString('base64url');
    res.cookie(ADMIN_OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: ADMIN_AUTH_PATH,
      maxAge: ADMIN_OAUTH_STATE_TTL_SECONDS * 1000,
    });
    res.redirect(302, this.slack.authorizeUrl(settings, state));
  }

  @Get('slack/callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') slackError: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const settings = this.config.get();
    res.clearCookie(ADMIN_OAUTH_STATE_COOKIE, { path: ADMIN_AUTH_PATH });
    const backToPortal = (fragment: Record<string, string>) =>
      res.redirect(
        302,
        `${settings.webUrl}/admin/auth/callback#${new URLSearchParams(fragment).toString()}`,
      );

    if (slackError) return backToPortal({ error: 'cancelled' });
    const expected = readCookie(req, ADMIN_OAUTH_STATE_COOKIE);
    if (!code || !state || !expected || !sameText(state, expected)) {
      return backToPortal({ error: 'expired' });
    }

    try {
      const identity = await this.slack.identify(settings, code);
      if (identity.teamId !== settings.slackTeamId) {
        this.logger.warn(
          'Admin portal sign-in refused: not in the Giga Slack workspace',
        );
        return backToPortal({ error: 'workspace' });
      }
      const account = await this.users.signIn(identity, settings.adminEmails);
      const token = this.sessions.issue({
        userId: account.id,
        email: account.email,
      });
      return backToPortal({ token });
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 403) {
        return backToPortal({ error: 'switched_off' });
      }
      this.logger.error(
        `Admin portal sign-in failed: ${(error as Error)?.message}`,
      );
      return backToPortal({ error: 'failed' });
    }
  }

  /** Who is signed in, their role and what they may do. */
  @Get('me')
  @UseGuards(AdminAuthGuard)
  me(@CurrentAdmin() account: AdminAccount): AdminAccountDto {
    return toAccountDto(account);
  }
}

function readCookie(req: Request, name: string): string | undefined {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return undefined;
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
