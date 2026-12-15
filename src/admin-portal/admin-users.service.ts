import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLES,
  AdminRoleName,
} from './admin-portal.constants';
import {
  AdminAccountDto,
  AdminRoleDto,
  AdminUserDto,
  AdminUsersPageDto,
  ListAdminUsersQueryDto,
  UpdateAdminUserDto,
} from './admin-users.dto';
import { SlackIdentity } from './slack-oauth.service';

const ROLE_WITH_PERMISSIONS = {
  roleAssignments: {
    where: { deleted: null },
    orderBy: { id: 'desc' },
    take: 1,
    include: {
      role: {
        include: { rolePermissions: { where: { deleted: null } } },
      },
    },
  },
} satisfies Prisma.UsersInclude;

type UserWithRole = Prisma.UsersGetPayload<{
  include: typeof ROLE_WITH_PERMISSIONS;
}>;

/** The signed-in person, as the guard hands it to the controllers. */
export interface AdminAccount {
  id: number;
  email: string;
  isActive: boolean;
  role: AdminRoleName | string | null;
  permissions: string[];
}

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records a Slack sign-in. New people start as "Read Only"; people listed in
   * ADMIN_PORTAL_ADMIN_EMAILS are always switched on and made Admin, so the
   * portal can never be left without an admin.
   */
  async signIn(
    identity: SlackIdentity,
    adminEmails: string[],
  ): Promise<AdminAccount> {
    const email = identity.email.trim().toLowerCase();
    const isListedAdmin = adminEmails.includes(email);
    const now = new Date();

    let user = await this.findByEmail(email);
    if (user && !user.is_active && !isListedAdmin) {
      throw new ForbiddenException(
        'Your access to the admin portal is switched off. Ask an admin to switch it on.',
      );
    }

    const [firstName, ...rest] = (identity.name ?? '').trim().split(/\s+/);
    if (!user) {
      const role = await this.roleByName(
        isListedAdmin ? ADMIN_ROLES.ADMIN : ADMIN_ROLES.READ_ONLY,
      );
      await this.prisma.$transaction(async (tx) => {
        const created = await tx.users.create({
          data: {
            email,
            username: email,
            first_name: firstName || null,
            last_name: rest.join(' ') || null,
            is_active: true,
            last_login: now,
          },
        });
        await tx.customAuthUserRoleRelationship.create({
          data: {
            user_id: created.id,
            role_id: role.id,
            created: now,
            last_modified_at: now,
          },
        });
      });
      user = await this.findByEmail(email);
    } else {
      await this.prisma.users.update({
        where: { id: user.id },
        data: {
          last_login: now,
          ...(isListedAdmin && { is_active: true }),
          ...(!user.first_name && firstName && { first_name: firstName }),
          ...(!user.last_name &&
            rest.length > 0 && { last_name: rest.join(' ') }),
        },
      });
      const currentRole = user.roleAssignments[0]?.role?.name;
      if (isListedAdmin && currentRole !== ADMIN_ROLES.ADMIN) {
        await this.setRole(user.id, ADMIN_ROLES.ADMIN, null);
      } else if (!currentRole) {
        await this.setRole(user.id, ADMIN_ROLES.READ_ONLY, null);
      }
      user = await this.findByEmail(email);
    }
    return toAccount(user);
  }

  /** The person behind a sign-in token; refuses people switched off since. */
  async account(userId: number): Promise<AdminAccount> {
    const user = await this.prisma.users.findUnique({
      where: { id: userId },
      include: ROLE_WITH_PERMISSIONS,
    });
    if (!user) throw new UnauthorizedException('Sign in again.');
    if (!user.is_active) {
      throw new ForbiddenException(
        'Your access to the admin portal is switched off. Ask an admin to switch it on.',
      );
    }
    return toAccount(user);
  }

  async list(query: ListAdminUsersQueryDto): Promise<AdminUsersPageDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim();
    const where: Prisma.UsersWhereInput = search
      ? {
          OR: [
            { first_name: { contains: search, mode: 'insensitive' } },
            { last_name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {};
    const [users, total, roles] = await Promise.all([
      this.prisma.users.findMany({
        where,
        include: ROLE_WITH_PERMISSIONS,
        orderBy: [
          { last_login: { sort: 'desc', nulls: 'last' } },
          { id: 'asc' },
        ],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.users.count({ where }),
      this.roles(),
    ]);
    return {
      data: users.map(toUserDto),
      roles,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Switches a person on or off and/or changes their role. Nobody can change
   * themselves, and the last active Admin cannot be switched off or demoted.
   */
  async update(
    id: number,
    changes: UpdateAdminUserDto,
    actor: AdminAccount,
  ): Promise<AdminUserDto> {
    if (changes.is_active === undefined && changes.role === undefined) {
      throw new BadRequestException('Nothing to change.');
    }
    if (id === actor.id) {
      throw new ForbiddenException('You cannot change your own access.');
    }
    if (
      changes.role !== undefined &&
      !actor.permissions.includes(ADMIN_PERMISSIONS.CAN_UPDATE_USER_ROLE)
    ) {
      throw new ForbiddenException('You cannot change roles.');
    }

    const user = await this.prisma.users.findUnique({
      where: { id },
      include: ROLE_WITH_PERMISSIONS,
    });
    if (!user) throw new NotFoundException('User not found.');

    const isAdmin = user.roleAssignments[0]?.role?.name === ADMIN_ROLES.ADMIN;
    const losesAdmin =
      isAdmin &&
      user.is_active &&
      (changes.is_active === false ||
        (changes.role !== undefined && changes.role !== ADMIN_ROLES.ADMIN));
    if (losesAdmin && (await this.activeAdminCount()) <= 1) {
      throw new BadRequestException(
        'The portal needs at least one active Admin.',
      );
    }

    if (
      changes.is_active !== undefined &&
      changes.is_active !== user.is_active
    ) {
      await this.prisma.users.update({
        where: { id },
        data: { is_active: changes.is_active },
      });
    }
    if (
      changes.role !== undefined &&
      changes.role !== user.roleAssignments[0]?.role?.name
    ) {
      await this.setRole(id, changes.role, actor.id);
    }

    const updated = await this.prisma.users.findUnique({
      where: { id },
      include: ROLE_WITH_PERMISSIONS,
    });
    return toUserDto(updated);
  }

  private findByEmail(email: string): Promise<UserWithRole | null> {
    return this.prisma.users.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      include: ROLE_WITH_PERMISSIONS,
    });
  }

  private async roles(): Promise<AdminRoleDto[]> {
    const rows = await this.prisma.customAuthRole.findMany({
      where: { deleted: null, name: { in: Object.values(ADMIN_ROLES) } },
      select: { id: true, name: true, description: true },
      orderBy: { id: 'asc' },
    });
    return rows;
  }

  private async roleByName(name: AdminRoleName) {
    const role = await this.prisma.customAuthRole.findFirst({
      where: { deleted: null, name },
    });
    if (!role) {
      throw new Error(
        `Role "${name}" is missing; run the database migrations.`,
      );
    }
    return role;
  }

  /** Replaces the person's role assignment, keeping the old one as deleted. */
  private async setRole(
    userId: number,
    roleName: AdminRoleName,
    actorId: number | null,
  ) {
    const role = await this.roleByName(roleName);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.customAuthUserRoleRelationship.updateMany({
        where: { user_id: userId, deleted: null },
        data: {
          deleted: now,
          last_modified_at: now,
          last_modified_by_id: actorId,
        },
      }),
      this.prisma.customAuthUserRoleRelationship.create({
        data: {
          user_id: userId,
          role_id: role.id,
          created: now,
          last_modified_at: now,
          created_by_id: actorId,
          last_modified_by_id: actorId,
        },
      }),
    ]);
  }

  private activeAdminCount(): Promise<number> {
    return this.prisma.users.count({
      where: {
        is_active: true,
        roleAssignments: {
          some: {
            deleted: null,
            role: { name: ADMIN_ROLES.ADMIN, deleted: null },
          },
        },
      },
    });
  }
}

function toAccount(user: UserWithRole): AdminAccount {
  const role = user.roleAssignments[0]?.role;
  return {
    id: user.id,
    email: user.email,
    isActive: user.is_active,
    role: role?.name ?? null,
    permissions: [...new Set(role?.rolePermissions.map((p) => p.slug) ?? [])],
  };
}

function toUserDto(user: UserWithRole): AdminUserDto {
  return {
    id: user.id,
    email: user.email,
    first_name: user.first_name,
    last_name: user.last_name,
    is_active: user.is_active,
    role: user.roleAssignments[0]?.role?.name ?? null,
    last_login: user.last_login,
    created_at: user.created_at,
  };
}

export function toAccountDto(account: AdminAccount): AdminAccountDto {
  return {
    id: account.id,
    email: account.email,
    role: account.role,
    permissions: account.permissions,
  };
}
