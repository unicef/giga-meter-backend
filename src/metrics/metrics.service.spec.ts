import { Test, TestingModule } from '@nestjs/testing';
import { MetricsService } from './metrics.service';
import { PrismaService } from '../prisma/prisma.service';
import { mockMetricsDto } from '../common/mock-objects';
import { Prisma } from '@prisma/client';
import { v1SchoolScope } from '../common/facility-scope';

describe('MetricsService', () => {
  let service: MetricsService;
  let prisma: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [MetricsService, PrismaService],
    }).compile();

    service = module.get<MetricsService>(MetricsService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Metrics', () => {
    // it('should return metrics', async () => {
    //   jest
    //     .spyOn(prisma.dailycheckapp_country, 'count')
    //     .mockResolvedValue(mockMetricsDto.countries);
    //   jest
    //     .spyOn(prisma.dailycheckapp_school, 'count')
    //     .mockResolvedValue(mockMetricsDto.schools);
    //   jest
    //     .spyOn(prisma.measurements, 'count')
    //     .mockResolvedValue(mockMetricsDto.measurements);

    //   const metrics = await service.get();
    //   expect(metrics).toEqual(mockMetricsDto);
    // });

    it('should count distinct registered health facilities', async () => {
      prisma.$queryRaw = jest.fn().mockResolvedValue([{ count: BigInt(3) }]);
      prisma.dailycheckapp_school.groupBy = jest
        .fn()
        .mockResolvedValue([
          { giga_id_school: 'school1' },
          { giga_id_school: 'school2' },
        ]);
      const registrationGroupByMock = jest
        .fn()
        .mockResolvedValue([
          { giga_id_health: 'health1' },
          { giga_id_health: 'health2' },
          { giga_id_health: 'health3' },
        ]);
      prisma.registration.groupBy = registrationGroupByMock;
      prisma.measurements.count = jest.fn().mockResolvedValue(42);

      const metrics = await service.get();

      expect(metrics).toEqual({
        countries: 3,
        schools: 2,
        health_facilities: 3,
        measurements: 42,
      });
      // Only health-type registrations that actually carry a giga id count.
      expect(registrationGroupByMock).toHaveBeenCalledWith({
        by: ['giga_id_health'],
        where: {
          facility_type: { code: 'health' },
          giga_id_health: { not: null },
        },
      });
    });


    it('counts countries and measurements from school rows only', async () => {
      const queryRawMock = jest.fn().mockResolvedValue([{ count: BigInt(2) }]);
      prisma.$queryRaw = queryRawMock;
      prisma.registration.groupBy = jest.fn().mockResolvedValue([]);
      prisma.dailycheckapp_school.groupBy = jest.fn().mockResolvedValue([]);
      const countMock = jest.fn().mockResolvedValue(5);
      prisma.measurements.count = countMock;

      await service.get();

      const [strings, ...values] = queryRawMock.mock.calls[0];
      const sql = Prisma.sql(strings, ...values).sql;
      expect(sql).toContain(
        "facility_type_id IS NULL OR facility_type_id IN (SELECT id FROM facility_type WHERE code = 'school')",
      );
      expect(countMock.mock.calls[0][0].where).toEqual(
        expect.objectContaining({ AND: [v1SchoolScope()] }),
      );
    });

    it('should handle database error for country', async () => {
      // Mock the raw query for countries
      const queryRawMock = jest
        .fn()
        .mockRejectedValue(new Error('Database error'));
      prisma.$queryRaw = queryRawMock;

      // Mock the groupBy function for schools
      const schoolGroupByMock = jest
        .fn()
        .mockResolvedValue([
          { giga_id_school: 'school1', _count: { giga_id_school: 1 } },
        ]);
      prisma.dailycheckapp_school.groupBy = schoolGroupByMock;

      // Mock the count function for measurements with where clause
      const countMock = jest
        .fn()
        .mockResolvedValue(mockMetricsDto.measurements);
      prisma.measurements.count = countMock;

      await expect(service.get()).rejects.toThrow('Database error');
    });

    // it('should handle database error for school', async () => {
    //   jest
    //     .spyOn(prisma.dailycheckapp_country, 'count')
    //     .mockResolvedValue(mockMetricsDto.countries);
    //   jest
    //     .spyOn(prisma.dailycheckapp_school, 'count')
    //     .mockRejectedValue(new Error('Database error'));
    //   jest
    //     .spyOn(prisma.measurements, 'count')
    //     .mockResolvedValue(mockMetricsDto.measurements);

    //   await expect(service.get()).rejects.toThrow('Database error');
    // });

    // it('should handle database error for measurement', async () => {
    //   jest
    //     .spyOn(prisma.dailycheckapp_country, 'count')
    //     .mockResolvedValue(mockMetricsDto.countries);
    //   jest
    //     .spyOn(prisma.dailycheckapp_school, 'count')
    //     .mockResolvedValue(mockMetricsDto.schools);
    //   jest
    //     .spyOn(prisma.measurements, 'count')
    //     .mockRejectedValue(new Error('Database error'));

    //   await expect(service.get()).rejects.toThrow('Database error');
    // });
  });
});
