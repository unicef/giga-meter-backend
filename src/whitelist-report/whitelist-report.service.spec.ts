import { WhitelistReportService } from './whitelist-report.service';

describe('WhitelistReportService', () => {
  const prisma = {
    dailycheckapp_country: { findMany: jest.fn() },
    school: { findMany: jest.fn() },
  };
  const service = new WhitelistReportService(prisma as any);

  beforeEach(() => jest.resetAllMocks());

  describe('countries', () => {
    it('lists each country once, sorted by name, with its earliest date', async () => {
      prisma.dailycheckapp_country.findMany.mockResolvedValue([
        {
          code: 'ke',
          name: 'Kenya',
          created: null,
          created_at: new Date('2025-03-02T10:00:00Z'),
        },
        {
          code: 'KE',
          name: 'Kenya',
          created: null,
          created_at: new Date('2024-01-05T10:00:00Z'),
        },
        { code: 'BR', name: 'Brazil', created: '2026-10-05', created_at: null },
        { code: 'GT', name: null, created: null, created_at: null },
        { code: '  ', name: 'Nowhere', created: null, created_at: null },
      ]);

      await expect(service.countries()).resolves.toEqual([
        { code: 'BR', name: 'Brazil', whitelistedOn: '2026-10-05' },
        { code: 'GT', name: 'GT', whitelistedOn: null },
        { code: 'KE', name: 'Kenya', whitelistedOn: '2024-01-05' },
      ]);
    });

    it('keeps a dated row over an undated one for the same country', async () => {
      prisma.dailycheckapp_country.findMany.mockResolvedValue([
        { code: 'KE', name: 'Kenya', created: null, created_at: null },
        { code: 'KE', name: 'Kenya', created: '2024-01-05', created_at: null },
      ]);

      await expect(service.countries()).resolves.toEqual([
        { code: 'KE', name: 'Kenya', whitelistedOn: '2024-01-05' },
      ]);
    });
  });

  describe('testSchools', () => {
    it('asks for live schools with "test" in the school ID, without load tests', async () => {
      prisma.school.findMany.mockResolvedValue([]);
      await service.testSchools();

      const query = prisma.school.findMany.mock.calls[0][0];
      expect(query.where).toEqual({
        deleted: null,
        AND: [
          { external_id: { contains: 'test', mode: 'insensitive' } },
          {
            NOT: { external_id: { contains: 'loadtest', mode: 'insensitive' } },
          },
        ],
      });
      expect(query.take).toBe(5000);
    });

    it('returns the school ID, name and Giga ID, skipping rows without a country', async () => {
      prisma.school.findMany.mockResolvedValue([
        {
          country_code: 'fj',
          external_id: 'FijiTestSchool1',
          name: 'Fiji test school 1',
          giga_id_school: 'abc',
        },
        {
          country_code: null,
          external_id: 'LostTestSchool',
          name: 'x',
          giga_id_school: null,
        },
        {
          country_code: 'TJ',
          external_id: 'TajikistanTestSchool1',
          name: null,
          giga_id_school: null,
        },
      ]);

      await expect(service.testSchools()).resolves.toEqual([
        {
          countryCode: 'FJ',
          schoolId: 'FijiTestSchool1',
          name: 'Fiji test school 1',
          gigaId: 'abc',
        },
        {
          countryCode: 'TJ',
          schoolId: 'TajikistanTestSchool1',
          name: '',
          gigaId: null,
        },
      ]);
    });
  });
});
