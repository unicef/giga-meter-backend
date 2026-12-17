import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ADMIN_ROLES, AdminRoleName } from './admin-portal.constants';

export const ADMIN_USER_ACCESS = ['admin', 'viewer', 'off'] as const;
export type AdminUserAccess = (typeof ADMIN_USER_ACCESS)[number];

export class ListAdminUsersQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: 'Part of a name or email' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: ADMIN_USER_ACCESS,
    description:
      'Only active Admins, only active Viewers, or only people switched off',
  })
  @IsOptional()
  @IsIn(ADMIN_USER_ACCESS)
  access?: AdminUserAccess;
}

/** Leave a field out to keep it; null is not a value and is refused. */
const unlessLeftOut = ValidateIf((_, value) => value !== undefined);

export class UpdateAdminUserDto {
  @ApiPropertyOptional({
    description: 'Switch the person on (true) or off (false)',
  })
  @unlessLeftOut
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ enum: Object.values(ADMIN_ROLES) })
  @unlessLeftOut
  @IsIn(Object.values(ADMIN_ROLES))
  role?: AdminRoleName;
}

const BASE64URL = /^[A-Za-z0-9_-]+$/;

export class ExchangeSignInCodeDto {
  @IsString()
  @MaxLength(100)
  @Matches(BASE64URL)
  code: string;

  /** The random value the portal made before it went to Slack. */
  @IsString()
  @MinLength(43)
  @MaxLength(128)
  @Matches(BASE64URL)
  verifier: string;
}

export class AdminSessionDto {
  token: string;
}

export class AdminRoleDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional() description: string | null;
}

export class AdminUserDto {
  @ApiProperty() id: number;
  @ApiProperty() email: string;
  @ApiPropertyOptional() first_name: string | null;
  @ApiPropertyOptional() last_name: string | null;
  @ApiProperty() is_active: boolean;
  @ApiPropertyOptional() role: string | null;
  @ApiPropertyOptional() last_login: Date | null;
  @ApiProperty() created_at: Date;
}

export class AdminUsersPageMetaDto {
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty() total: number;
  @ApiProperty() totalPages: number;
}

/** How many people match the search in each access group. */
export class AdminUsersCountsDto {
  @ApiProperty() all: number;
  @ApiProperty() admin: number;
  @ApiProperty() viewer: number;
  @ApiProperty() off: number;
}

export class AdminUsersPageDto {
  @ApiProperty({ type: [AdminUserDto] }) data: AdminUserDto[];
  @ApiProperty({ type: [AdminRoleDto] }) roles: AdminRoleDto[];
  @ApiProperty({ type: AdminUsersPageMetaDto }) meta: AdminUsersPageMetaDto;
  @ApiProperty({ type: AdminUsersCountsDto }) counts: AdminUsersCountsDto;
}

export class AdminAccountDto {
  @ApiProperty() id: number;
  @ApiProperty() email: string;
  @ApiPropertyOptional() role: string | null;
  @ApiProperty({ type: [String] }) permissions: string[];
}
