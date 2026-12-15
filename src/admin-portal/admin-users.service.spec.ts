import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AdminUsersService } from './admin-users.service';

/**
 * Rules of the Users table with the database mocked. The full sign-in and
 * update flow against a real database is in admin-users.service.db.spec.ts.
 */
describe('AdminUsersService rules', () => {
  const prisma = {
    users: { findUnique: jest.fn(), update: jest.fn(), count: jest.fn() },
    customAuthRole: { findFirst: jest.fn() },
    customAuthUserRoleRelationship: {
      updateMany: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn(),
    $executeRaw: jest.fn(),
  };
  const service = new AdminUsersService(prisma as any);

  const admin = {
    id: 1,
    email: 'admin@example.org',
    isActive: true,
    role: 'Admin',
    permissions: ['can_update_user', 'can_update_user_role'],
  };
  const row = (id: number, role: string, isActive = true) => ({
    id,
    email: `${id}@example.org`,
    first_name: null,
    last_name: null,
    is_active: isActive,
    last_login: null,
    created_at: new Date(0),
    roleAssignments: [{ role: { name: role, rolePermissions: [] } }],
  });

  beforeEach(() => {
    jest.resetAllMocks();
    // The service hands the same client into its transaction callback.
    prisma.$transaction.mockImplementation((work) => work(prisma));
  });

  it.each([0, -1, 2_147_483_648, 1.5])('refuses the user id %p', async (id) => {
    await expect(
      service.update(id, { is_active: false }, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('takes the access lock before reading anything', async () => {
    const order: string[] = [];
    prisma.$executeRaw.mockImplementation(async () => order.push('lock'));
    prisma.users.findUnique.mockImplementation(async () => {
      order.push('read');
      return row(3, 'Read Only');
    });
    await service.update(3, { is_active: false }, admin);
    expect(order[0]).toBe('lock');
    expect(prisma.$executeRaw.mock.calls[0][0].join('')).toContain(
      'pg_advisory_xact_lock',
    );
  });

  it('refuses an empty change', async () => {
    await expect(service.update(2, {}, admin)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses changes to yourself', async () => {
    await expect(
      service.update(1, { is_active: false }, admin),
    ).rejects.toThrow(ForbiddenException);
  });

  it('refuses role changes without the role permission', async () => {
    const limited = { ...admin, permissions: ['can_update_user'] };
    await expect(service.update(2, { role: 'Admin' }, limited)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.users.findUnique).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown person', async () => {
    prisma.users.findUnique.mockResolvedValue(null);
    await expect(
      service.update(99, { is_active: false }, admin),
    ).rejects.toThrow(NotFoundException);
  });

  it('keeps the last active Admin', async () => {
    prisma.users.findUnique.mockResolvedValue(row(2, 'Admin'));
    prisma.users.count.mockResolvedValue(1);
    await expect(
      service.update(2, { is_active: false }, admin),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.update(2, { role: 'Read Only' }, admin),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.users.update).not.toHaveBeenCalled();
  });

  it('switches someone off when another Admin remains', async () => {
    prisma.users.findUnique
      .mockResolvedValueOnce(row(2, 'Admin'))
      .mockResolvedValueOnce(row(2, 'Admin', false));
    prisma.users.count.mockResolvedValue(2);
    const result = await service.update(2, { is_active: false }, admin);
    expect(prisma.users.update).toHaveBeenCalledWith({
      where: { id: 2 },
      data: { is_active: false },
    });
    expect(result).toMatchObject({ id: 2, is_active: false, role: 'Admin' });
  });

  it('does not count Admins when a viewer is switched off', async () => {
    prisma.users.findUnique
      .mockResolvedValueOnce(row(3, 'Read Only'))
      .mockResolvedValueOnce(row(3, 'Read Only', false));
    await service.update(3, { is_active: false }, admin);
    expect(prisma.users.count).not.toHaveBeenCalled();
  });
});
