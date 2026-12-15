import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AdminAuthController } from './admin-auth.controller';
import { AdminAuthGuard } from './admin-auth.guard';
import { AdminPortalConfig } from './admin-portal.config';
import { AdminSessionService } from './admin-session.service';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { SlackOAuthService } from './slack-oauth.service';

/** Admin portal backend: Sign in with Slack and the Users table. */
@Module({
  imports: [HttpModule, PrismaModule],
  controllers: [AdminAuthController, AdminUsersController],
  providers: [
    AdminPortalConfig,
    AdminSessionService,
    AdminUsersService,
    SlackOAuthService,
    AdminAuthGuard,
  ],
})
export class AdminPortalModule {}
