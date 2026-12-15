import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../common/public.decorator';
import { AdminAuthGuard } from './admin-auth.guard';
import {
  AdminWhitelistDto,
  AdminWhitelistService,
} from './admin-whitelist.service';

/**
 * The admin portal's Countries page. Open to everyone signed in to the
 * portal. @Public() skips the app API-key guards; AdminAuthGuard checks the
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
}
