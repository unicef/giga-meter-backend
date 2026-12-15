import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Logger,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { randomBytes } from 'crypto';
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
import { AdminSignInCodes, sameText } from './admin-sign-in-codes';
import {
  AdminAccountDto,
  AdminSessionDto,
  ExchangeSignInCodeDto,
} from './admin-users.dto';
import {
  AdminAccount,
  AdminUsersService,
  toAccountDto,
} from './admin-users.service';
import { SlackOAuthService } from './slack-oauth.service';

/**
 * Sign in with Slack for the admin portal.
 *
 * 1. The portal makes a random `verifier`, keeps it in the tab, and sends the
 *    browser to /slack/start?challenge=<SHA-256 of the verifier>.
 * 2. We send it on to Slack with a random `state`, kept with the challenge in
 *    a short-lived cookie so only this browser can finish the sign-in.
 * 3. Slack sends it back to /slack/callback. We check the state, ask Slack who
 *    the person is, check they are in Giga's workspace and record the sign-in.
 *    The browser goes back to the portal with a one-minute, single-use code in
 *    the URL fragment, never the session token itself.
 * 4. The portal posts the code and its verifier to /exchange and gets the
 *    session token. A code is useless without the verifier from step 1.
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
    private readonly codes: AdminSignInCodes,
  ) {}

  @Get('slack/start')
  start(
    @Query('challenge') challenge: string | undefined,
    @Res() res: Response,
  ): void {
    const settings = this.config.get();
    if (!challenge || !CHALLENGE_PATTERN.test(challenge)) {
      throw new BadRequestException('Start sign-in from the admin portal.');
    }
    const state = randomBytes(32).toString('base64url');
    // Both parts are base64url, so a dot separates them safely.
    res.cookie(ADMIN_OAUTH_STATE_COOKIE, `${state}.${challenge}`, {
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
    const [expected, challenge] = (
      readCookie(req, ADMIN_OAUTH_STATE_COOKIE) ?? ''
    ).split('.');
    if (
      !code ||
      !state ||
      !expected ||
      !challenge ||
      !sameText(state, expected)
    ) {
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
      const signInCode = await this.codes.create({
        userId: account.id,
        email: account.email,
        challenge,
      });
      return backToPortal({ code: signInCode });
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

  /** Swap the one-time code from the callback for a session token. */
  @Post('exchange')
  @HttpCode(200)
  @UsePipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  )
  async exchange(
    @Body() body: ExchangeSignInCodeDto,
  ): Promise<AdminSessionDto> {
    this.config.get();
    const signedIn = await this.codes.redeem(body.code, body.verifier);
    if (!signedIn) {
      throw new UnauthorizedException('This sign-in link has expired.');
    }
    const account = await this.users.account(signedIn.userId);
    return {
      token: this.sessions.issue({ userId: account.id, email: account.email }),
    };
  }

  /** Who is signed in, their role and what they may do. */
  @Get('me')
  @UseGuards(AdminAuthGuard)
  me(@CurrentAdmin() account: AdminAccount): AdminAccountDto {
    return toAccountDto(account);
  }
}

/** base64url SHA-256: 43 characters. */
const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function readCookie(req: Request, name: string): string | undefined {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
