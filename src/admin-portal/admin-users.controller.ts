import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../common/public.decorator';
import {
  AdminAuthGuard,
  CurrentAdmin,
  RequireAdminPermissions,
} from './admin-auth.guard';
import { ADMIN_PERMISSIONS } from './admin-portal.constants';
import {
  AdminUserDto,
  AdminUsersPageDto,
  ListAdminUsersQueryDto,
  UpdateAdminUserDto,
} from './admin-users.dto';
import { AdminAccount, AdminUsersService } from './admin-users.service';

/**
 * The admin portal's Users table. @Public() skips the app API-key guards;
 * AdminAuthGuard checks the portal sign-in and permissions instead.
 */
@Public()
@ApiExcludeController()
@UseGuards(AdminAuthGuard)
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
@Controller('api/v1/admin-users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @RequireAdminPermissions(
    ADMIN_PERMISSIONS.CAN_ACCESS_USERS_TAB,
    ADMIN_PERMISSIONS.CAN_VIEW_USER,
  )
  list(@Query() query: ListAdminUsersQueryDto): Promise<AdminUsersPageDto> {
    return this.users.list(query);
  }

  /** Switch a person on or off and/or change their role. Admins only. */
  @Put(':id')
  @RequireAdminPermissions(ADMIN_PERMISSIONS.CAN_UPDATE_USER)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() changes: UpdateAdminUserDto,
    @CurrentAdmin() actor: AdminAccount,
  ): Promise<AdminUserDto> {
    return this.users.update(id, changes, actor);
  }
}
