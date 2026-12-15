import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WhitelistReportModule } from '../whitelist-report/whitelist-report.module';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthGuard } from './admin-auth.guard';
import { AdminPortalConfig } from './admin-portal.config';
import { AdminSessionService } from './admin-session.service';
import { ADMIN_PORTAL_REDIS, AdminSignInCodes } from './admin-sign-in-codes';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { AdminWhitelistController } from './admin-whitelist.controller';
import { AdminWhitelistService } from './admin-whitelist.service';
import { SlackOAuthService } from './slack-oauth.service';

/** Admin portal backend: Sign in with Slack, the Users table and the Countries page. */
@Module({
  imports: [HttpModule, PrismaModule, WhitelistReportModule],
  controllers: [
    AdminAuthController,
    AdminUsersController,
    AdminWhitelistController,
  ],
  providers: [
    AdminPortalConfig,
    AdminSessionService,
    AdminUsersService,
    AdminWhitelistService,
    SlackOAuthService,
    AdminAuthGuard,
    AdminSignInCodes,
    {
      // The app's shared Redis connection, loaded only when this module is.
      provide: ADMIN_PORTAL_REDIS,
      useFactory: async () => (await import('../utils/redis.client')).default,
    },
  ],
})
export class AdminPortalModule {}
