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
  AdminUserAccess,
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

/** Holds a live Admin role (the same test the last-admin check uses). */
const HOLDS_ADMIN_ROLE: Prisma.UsersWhereInput = {
  roleAssignments: {
    some: { deleted: null, role: { name: ADMIN_ROLES.ADMIN, deleted: null } },
  },
};

/** The Users table's tabs. Everyone switched on who is not an Admin is a Viewer. */
const ACCESS_GROUPS: Record<AdminUserAccess, Prisma.UsersWhereInput> = {
  admin: { is_active: true, ...HOLDS_ADMIN_ROLE },
  viewer: { is_active: true, NOT: HOLDS_ADMIN_ROLE },
  off: { is_active: false },
};

/** Any fixed number; admin access changes take this Postgres lock in turn. */
const ACCESS_LOCK_KEY = 7_340_211;

/** users.id is a Postgres integer. */
const MAX_USER_ID = 2_147_483_647;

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
    const [firstName, ...rest] = (identity.name ?? '').trim().split(/\s+/);

    return this.inAccessLock(async (tx) => {
      const user = await findByEmail(tx, email);
      if (user && !user.is_active && !isListedAdmin) {
        throw new ForbiddenException(
          'Your access to the admin portal is switched off. Ask an admin to switch it on.',
        );
      }

      if (!user) {
        const role = await roleByName(
          tx,
          isListedAdmin ? ADMIN_ROLES.ADMIN : ADMIN_ROLES.READ_ONLY,
        );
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
      } else {
        await tx.users.update({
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
          await setRole(tx, user.id, ADMIN_ROLES.ADMIN, null);
        } else if (!currentRole) {
          await setRole(tx, user.id, ADMIN_ROLES.READ_ONLY, null);
        }
      }
      return toAccount(await findByEmail(tx, email));
    });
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
    const matching: Prisma.UsersWhereInput = search
      ? {
          OR: [
            { first_name: { contains: search, mode: 'insensitive' } },
            { last_name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {};
    const inGroup = (access: AdminUserAccess): Prisma.UsersWhereInput => ({
      AND: [matching, ACCESS_GROUPS[access]],
    });
    const where = query.access ? inGroup(query.access) : matching;

    const [users, total, roles, all, admin, viewer, off] = await Promise.all([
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
      this.prisma.users.count({ where: matching }),
      this.prisma.users.count({ where: inGroup('admin') }),
      this.prisma.users.count({ where: inGroup('viewer') }),
      this.prisma.users.count({ where: inGroup('off') }),
    ]);
    return {
      data: users.map(toUserDto),
      roles,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      counts: { all, admin, viewer, off },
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
    if (!Number.isInteger(id) || id < 1 || id > MAX_USER_ID) {
      throw new BadRequestException('Not a valid user id.');
    }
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

    return this.inAccessLock(async (tx) => {
      const user = await tx.users.findUnique({
        where: { id },
        include: ROLE_WITH_PERMISSIONS,
      });
      if (!user) throw new NotFoundException('User not found.');

      const currentRole = user.roleAssignments[0]?.role?.name;
      const losesAdmin =
        currentRole === ADMIN_ROLES.ADMIN &&
        user.is_active &&
        (changes.is_active === false ||
          (changes.role !== undefined && changes.role !== ADMIN_ROLES.ADMIN));
      if (losesAdmin && (await activeAdminCount(tx)) <= 1) {
        throw new BadRequestException(
          'The portal needs at least one active Admin.',
        );
      }

      if (
        changes.is_active !== undefined &&
        changes.is_active !== user.is_active
      ) {
        await tx.users.update({
          where: { id },
          data: { is_active: changes.is_active },
        });
      }
      if (changes.role !== undefined && changes.role !== currentRole) {
        await setRole(tx, id, changes.role, actor.id);
      }

      return toUserDto(
        await tx.users.findUnique({
          where: { id },
          include: ROLE_WITH_PERMISSIONS,
        }),
      );
    });
  }

  /**
   * Runs access changes one at a time, all or nothing. A database-wide lock
   * (held until the transaction ends) stops two admins from demoting each
   * other at once and leaving nobody in charge, and stops one person from
   * getting two live roles.
   */
  private inAccessLock<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ACCESS_LOCK_KEY})`;
      return work(tx);
    });
  }

  private async roles(): Promise<AdminRoleDto[]> {
    return this.prisma.customAuthRole.findMany({
      where: { deleted: null, name: { in: Object.values(ADMIN_ROLES) } },
      select: { id: true, name: true, description: true },
      orderBy: { id: 'asc' },
    });
  }
}

type Db = Prisma.TransactionClient;

function findByEmail(db: Db, email: string): Promise<UserWithRole | null> {
  return db.users.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    include: ROLE_WITH_PERMISSIONS,
  });
}

async function roleByName(db: Db, name: AdminRoleName) {
  const role = await db.customAuthRole.findFirst({
    where: { deleted: null, name },
  });
  if (!role) {
    throw new Error(`Role "${name}" is missing; run the database migrations.`);
  }
  return role;
}

/** Replaces the person's role assignment, keeping the old one as deleted. */
async function setRole(
  db: Db,
  userId: number,
  roleName: AdminRoleName,
  actorId: number | null,
) {
  const role = await roleByName(db, roleName);
  const now = new Date();
  await db.customAuthUserRoleRelationship.updateMany({
    where: { user_id: userId, deleted: null },
    data: {
      deleted: now,
      last_modified_at: now,
      last_modified_by_id: actorId,
    },
  });
  await db.customAuthUserRoleRelationship.create({
    data: {
      user_id: userId,
      role_id: role.id,
      created: now,
      last_modified_at: now,
      created_by_id: actorId,
      last_modified_by_id: actorId,
    },
  });
}

function activeAdminCount(db: Db): Promise<number> {
  return db.users.count({ where: ACCESS_GROUPS.admin });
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
