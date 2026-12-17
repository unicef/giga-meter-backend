import { ConflictException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { WhitelistReportService } from '../whitelist-report/whitelist-report.service';
import { AdminWhitelistService } from './admin-whitelist.service';

/**
 * Whitelisting against a real, migrated Postgres. Skipped unless
 * ADMIN_PORTAL_TEST_DATABASE_URL points at a throwaway database (see
 * admin-users.service.db.spec.ts). It adds and removes Tuvalu (TV) and
 * Nauru (NR) only.
 */
const url = process.env.ADMIN_PORTAL_TEST_DATABASE_URL;
const describeWithDb = url ? describe : describe.skip;
const CODES = ['TV', 'NR'];

describeWithDb('AdminWhitelistService with a database', () => {
  let prisma: PrismaClient;
  let service: AdminWhitelistService;

  const clean = async () => {
    await prisma.dailycheckapp_country.deleteMany({
      where: { code: { in: CODES } },
    });
    await prisma.country.deleteMany({ where: { code: { in: CODES } } });
  };

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url } } });
    service = new AdminWhitelistService(
      {} as any,
      new WhitelistReportService(prisma as any),
      prisma as any,
    );
  });
  beforeEach(clean);
  afterAll(async () => {
    await clean();
    await prisma.$disconnect();
  });

  it('lets Admins whitelist, and not viewers', async () => {
    const holders = await prisma.customAuthRolePermission.findMany({
      where: { slug: 'can_whitelist_country', deleted: null },
      select: { role: { select: { name: true } } },
    });
    expect(holders.map((h) => h.role.name)).toEqual(['Admin']);
  });

  it('adds the country once, even when two admins press at once', async () => {
    const meter = await prisma.country.create({
      data: { name: 'Tuvalu', code: 'TV' },
    });

    const results = await Promise.all([
      service.whitelist('TV', 'a@example.org'),
      service.whitelist('tv', 'b@example.org'),
    ]);

    expect(results.map((r) => r.added).sort()).toEqual([false, true]);
    const rows = await prisma.dailycheckapp_country.findMany({
      where: { code: 'TV' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      code: 'TV',
      name: 'Tuvalu',
      country_id: meter.id.toString(),
      code_iso3: 'TUV',
    });
    expect(results[0].country.whitelistedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('refuses a country with no Meter country row and adds nothing', async () => {
    await expect(
      service.whitelist('NR', 'a@example.org'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      await prisma.dailycheckapp_country.count({ where: { code: 'NR' } }),
    ).toBe(0);
  });
});
