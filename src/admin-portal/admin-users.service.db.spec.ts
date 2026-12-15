import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AdminUsersService } from './admin-users.service';

/**
 * The Users table against a real, migrated Postgres. Skipped unless
 * ADMIN_PORTAL_TEST_DATABASE_URL points at a throwaway database, e.g.
 *
 *   docker run -d --name gm-admin-pg -e POSTGRES_PASSWORD=pg -p 55432:5432 postgres:16
 *   DATABASE_URL=postgresql://postgres:pg@localhost:55432/postgres \
 *     npx prisma migrate deploy --schema=src/prisma/schema.prisma
 *   ADMIN_PORTAL_TEST_DATABASE_URL=postgresql://postgres:pg@localhost:55432/postgres \
 *     npx jest admin-users.service.db
 *
 * It deletes every row in the users and role-assignment tables.
 */
const url = process.env.ADMIN_PORTAL_TEST_DATABASE_URL;
const describeWithDb = url ? describe : describe.skip;

describeWithDb('AdminUsersService with a database', () => {
  let prisma: PrismaClient;
  let service: AdminUsersService;
  const admins = ['boss@example.org'];

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    service = new AdminUsersService(prisma as any);
  });

  beforeEach(async () => {
    await prisma.customAuthUserRoleRelationship.deleteMany();
    await prisma.users.deleteMany();
  });

  afterAll(async () => {
    await prisma.customAuthUserRoleRelationship.deleteMany();
    await prisma.users.deleteMany();
    await prisma.$disconnect();
  });

  const slack = (email: string, name = 'Ada Lovelace') => ({
    email,
    name,
    teamId: 'T-GIGA',
  });

  it('makes a first-time person a viewer who can open the Users table', async () => {
    const account = await service.signIn(slack('Viewer@Example.org'), admins);
    expect(account).toMatchObject({
      email: 'viewer@example.org',
      role: 'Read Only',
      isActive: true,
    });
    expect(account.permissions).toEqual(
      expect.arrayContaining([
        'can_view_own_profile',
        'can_access_users_tab',
        'can_view_user',
      ]),
    );
    expect(account.permissions).not.toContain('can_update_user');

    const row = await prisma.users.findUnique({
      where: { email: 'viewer@example.org' },
    });
    expect(row).toMatchObject({
      first_name: 'Ada',
      last_name: 'Lovelace',
      username: 'viewer@example.org',
    });
    expect(row.last_login).toBeInstanceOf(Date);
  });

  it('makes listed people Admin, and keeps them Admin', async () => {
    const boss = await service.signIn(slack('boss@example.org'), admins);
    expect(boss.role).toBe('Admin');
    expect(boss.permissions).toEqual(
      expect.arrayContaining(['can_update_user', 'can_update_user_role']),
    );

    // Someone demoted them directly in the database; the next sign-in restores it.
    const viewer = await prisma.customAuthRole.findFirst({
      where: { name: 'Read Only' },
    });
    await prisma.customAuthUserRoleRelationship.updateMany({
      where: { user_id: boss.id },
      data: { role_id: viewer.id },
    });
    await prisma.users.update({
      where: { id: boss.id },
      data: { is_active: false },
    });
    const again = await service.signIn(slack('boss@example.org'), admins);
    expect(again).toMatchObject({ role: 'Admin', isActive: true });
  });

  it('refuses people who were switched off', async () => {
    const person = await service.signIn(slack('off@example.org'), admins);
    await prisma.users.update({
      where: { id: person.id },
      data: { is_active: false },
    });
    await expect(
      service.signIn(slack('off@example.org'), admins),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.account(person.id)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('lets an Admin promote, demote and switch people off, keeping the role history', async () => {
    const boss = await service.signIn(slack('boss@example.org'), admins);
    const person = await service.signIn(slack('person@example.org'), admins);

    const promoted = await service.update(person.id, { role: 'Admin' }, boss);
    expect(promoted.role).toBe('Admin');
    expect((await service.account(person.id)).permissions).toContain(
      'can_update_user',
    );

    const demotedAndOff = await service.update(
      person.id,
      { role: 'Read Only', is_active: false },
      boss,
    );
    expect(demotedAndOff).toMatchObject({
      role: 'Read Only',
      is_active: false,
    });

    const history = await prisma.customAuthUserRoleRelationship.findMany({
      where: { user_id: person.id },
      orderBy: { id: 'asc' },
    });
    expect(history).toHaveLength(3);
    expect(history.filter((r) => r.deleted === null)).toHaveLength(1);
    expect(history[2].created_by_id).toBe(boss.id);
  });

  it('never leaves the portal without an active Admin', async () => {
    const boss = await service.signIn(slack('boss@example.org'), admins);
    const other = await service.signIn(slack('other@example.org'), admins);
    await service.update(other.id, { role: 'Admin' }, boss);
    const otherAdmin = await service.account(other.id);

    // Two Admins: one may switch the other off...
    await service.update(boss.id, { is_active: false }, otherAdmin);
    // ...but now `other` is the last active one and cannot be removed.
    const third = await service.signIn(slack('third@example.org'), admins);
    const actor = {
      ...(await service.account(third.id)),
      permissions: ['can_update_user', 'can_update_user_role'],
    };
    await expect(
      service.update(other.id, { is_active: false }, actor),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.update(other.id, { role: 'Read Only' }, actor),
    ).rejects.toThrow(BadRequestException);
  });

  it('lists people with search and pages, newest sign-in first', async () => {
    await service.signIn(slack('a@example.org', 'Alice Smith'), admins);
    await service.signIn(slack('b@example.org', 'Bob Jones'), admins);
    await service.signIn(slack('boss@example.org', 'The Boss'), admins);

    const all = await service.list({ page: 1, limit: 2 });
    expect(all.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(all.data[0].email).toBe('boss@example.org');
    expect(all.roles.map((r) => r.name)).toEqual(['Admin', 'Read Only']);

    const found = await service.list({ search: 'jones' });
    expect(found.data.map((u) => u.email)).toEqual(['b@example.org']);
    expect(found.data[0]).toMatchObject({
      role: 'Read Only',
      is_active: true,
      first_name: 'Bob',
    });
  });
});
