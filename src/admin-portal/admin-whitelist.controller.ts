import {
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../common/public.decorator';
import {
  AdminAuthGuard,
  CurrentAdmin,
  RequireAdminPermissions,
} from './admin-auth.guard';
import { ADMIN_PERMISSIONS } from './admin-portal.constants';
import { AdminAccount } from './admin-users.service';
import {
  AdminWhitelistDto,
  AdminWhitelistService,
  WhitelistResultDto,
} from './admin-whitelist.service';

/**
 * The admin portal's Countries page. Reading is open to everyone signed in to
 * the portal; whitelisting needs the can_whitelist_country permission. @Public() skips the app API-key guards; AdminAuthGuard checks the
 * portal sign-in instead.
 */
@Public()
@ApiExcludeController()
@UseGuards(AdminAuthGuard)
@Controller('api/v1/admin-whitelist')
export class AdminWhitelistController {
  constructor(private readonly whitelist: AdminWhitelistService) {}

  @Get()
  overview(): Promise<AdminWhitelistDto> {
    return this.whitelist.overview();
  }

  /**
   * Whitelist a country on this server. There is deliberately no way to
   * remove one.
   */
  @Post('countries/:code')
  @HttpCode(200)
  @RequireAdminPermissions(ADMIN_PERMISSIONS.CAN_WHITELIST_COUNTRY)
  add(
    @Param('code') code: string,
    @CurrentAdmin() actor: AdminAccount,
  ): Promise<WhitelistResultDto> {
    return this.whitelist.whitelist(code, actor.email);
  }
}
