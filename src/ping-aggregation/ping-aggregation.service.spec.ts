import { Test, TestingModule } from '@nestjs/testing';
import { PingAggregationService } from './ping-aggregation.service';
import { PrismaService } from 'src/prisma/prisma.service';
import redisClient from 'src/utils/redis.client';

jest.mock('src/utils/redis.client', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    set: jest.fn(),
  },
}));

import { Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';

const sqlOf = (call: any[]) => {
  const [strings, ...values] = call;
  return Prisma.sql(strings, ...values).sql;
};

describe('PingAggregationService', () => {
  let service: PingAggregationService;
  let prisma: PrismaService;

  const mockPrismaService = {
    connectivityPingChecksDailyAggr: {
      count: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    dailycheckapp_school: {
      findMany: jest.fn(),
    },
    connectivityPingChecksDailyAggrEntity: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
    facility_type: {
      findUnique: jest.fn(),
    },
    country: {
      findFirst: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PingAggregationService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<PingAggregationService>(PingAggregationService);
    prisma = module.get<PrismaService>(PrismaService);
    (redisClient.get as jest.Mock).mockResolvedValue(null);
    (redisClient.set as jest.Mock).mockResolvedValue('OK');
    mockPrismaService.dailycheckapp_school.findMany.mockResolvedValue([]);
    mockPrismaService.$executeRaw.mockResolvedValue(0);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getRawPings', () => {
    it('should throw an error if from and to are not provided', async () => {
      const query = { giga_id_school: 'school-1', page: 1, pageSize: 10 };
      await expect(service.getRawPings(query as any)).rejects.toThrow(
        'from and to both are required',
      );
    });

    it('should return paginated raw pings', async () => {
      const query = {
        giga_id_school: 'school-1',
        from: '2025-01-01',
        to: '2025-01-31',
        page: 1,
        pageSize: 10,
      };
      const mockData = [{ id: '1', giga_id_school: 'school-1' }];
      const total = 1;

      mockPrismaService.connectivityPingChecksDailyAggr.count.mockResolvedValue(
        total,
      );
      mockPrismaService.connectivityPingChecksDailyAggr.findMany.mockResolvedValue(
        mockData,
      );

      const result = await service.getRawPings(query);

      expect(prisma.connectivityPingChecksDailyAggr.count).toHaveBeenCalledWith(
        {
          where: {
            giga_id_school: query.giga_id_school,
            timestamp_date: {
              gte: new Date(query.from),
              lte: new Date(query.to),
            },
          },
        },
      );
      expect(
        prisma.connectivityPingChecksDailyAggr.findMany,
      ).toHaveBeenCalledWith({
        where: {
          giga_id_school: query.giga_id_school,
          timestamp_date: {
            gte: new Date(query.from),
            lte: new Date(query.to),
          },
        },
        orderBy: { timestamp_date: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      });

      expect(result).toEqual({
        meta: {
          page: query.page,
          pageSize: query.pageSize,
          total,
          aggregationSchedulerStatus: 'completed',
          aggregationSchedulerLastRunTime: 'not_found',
        },
        data: mockData,
      });
    });

    it('should return raw pings without pagination', async () => {
      const query = {
        giga_id_school: 'school-1',
        from: '2025-01-01',
        to: '2025-01-31',
      };
      const mockData = [
        { id: '1', giga_id_school: 'school-1' },
        { id: '2', giga_id_school: 'school-1' },
      ];
      const total = 2;

      mockPrismaService.connectivityPingChecksDailyAggr.count.mockResolvedValue(
        total,
      );
      mockPrismaService.connectivityPingChecksDailyAggr.findMany.mockResolvedValue(
        mockData,
      );

      const result = await service.getRawPings(query as any);

      expect(prisma.connectivityPingChecksDailyAggr.count).toHaveBeenCalledWith(
        {
          where: {
            giga_id_school: query.giga_id_school,
            timestamp_date: {
              gte: new Date(query.from),
              lte: new Date(query.to),
            },
          },
        },
      );
      expect(
        prisma.connectivityPingChecksDailyAggr.findMany,
      ).toHaveBeenCalledWith({
        where: {
          giga_id_school: query.giga_id_school,
          timestamp_date: {
            gte: new Date(query.from),
            lte: new Date(query.to),
          },
        },
        orderBy: { timestamp_date: 'desc' },
      });

      expect(result).toEqual({
        meta: {
          page: undefined,
          pageSize: undefined,
          total,
          aggregationSchedulerStatus: 'completed',
          aggregationSchedulerLastRunTime: 'not_found',
        },
        data: mockData,
      });
    });

    it('should handle errors', async () => {
      const query = {
        giga_id_school: 'school-1',
        page: 1,
        pageSize: 10,
        from: '2025-01-01',
        to: '2025-01-31',
      };
      const error = new Error('Test Error');
      mockPrismaService.connectivityPingChecksDailyAggr.count.mockRejectedValue(
        error,
      );

      await expect(service.getRawPings(query)).rejects.toThrow(error);
    });
  });

  describe('aggregateDailyPingData', () => {
    it('should aggregate ping data for a specific date', async () => {
      const targetDate = new Date('2025-01-01T00:00:00.000Z');
      const queryResult = [
        {
          giga_id_school: 'school-1',
          device_id: 'device-1',
          isconnectedtruesum: 80,
          isconnectedallsum: 100,
          latencyavg: 50,
        },
      ];
      mockPrismaService.$queryRaw.mockResolvedValue(queryResult);
      mockPrismaService.connectivityPingChecksDailyAggr.findMany.mockResolvedValue(
        [],
      );
      mockPrismaService.connectivityPingChecksDailyAggr.createMany.mockResolvedValue(
        { count: 1 },
      );

      await service.aggregateDailyPingData(targetDate);

      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(
        prisma.connectivityPingChecksDailyAggr.findMany,
      ).toHaveBeenCalled();
      expect(
        prisma.connectivityPingChecksDailyAggr.createMany,
      ).toHaveBeenCalledWith({
        data: [
          {
            timestamp_date: targetDate,
            giga_id_school: 'school-1',
            browser_id: 'device-1',
            app_instance_id: null,
            device_id: null,
            is_connected_true: 80,
            is_connected_all: 100,
            uptime: 80,
            unloaded_latency_avg: 50,
          },
        ],
        skipDuplicates: true,
      });
    });

    it('aggregates school pings only, keyed by registration when there is no browser id', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([]);

      await service.aggregateDailyPingData(new Date('2025-01-01T00:00:00.000Z'));

      const sql = Prisma.join(
        [mockPrismaService.$queryRaw.mock.calls[0][0]].map(
          (strings: TemplateStringsArray) =>
            Prisma.sql(strings, ...mockPrismaService.$queryRaw.mock.calls[0].slice(1)),
        ),
      ).sql;
      expect(sql).toContain('giga_id_school IS NOT NULL');
      expect(sql).toContain("facility_type_id IS NULL OR facility_type_id IN (SELECT id FROM facility_type WHERE code = 'school')");
      expect(sql).toContain("COALESCE(browser_id, 'registration:' || registration_id::text)");
    });

    it("should carry each registration's device ID", async () => {
      // Two Windows users registered the same PC: two browser_ids, one device.
      const targetDate = new Date('2025-01-01T00:00:00.000Z');
      mockPrismaService.$queryRaw.mockResolvedValue([
        {
          giga_id_school: 'school-1',
          device_id: 'browser-a',
          isconnectedtruesum: 8,
          isconnectedallsum: 10,
          latencyavg: 50,
        },
        {
          giga_id_school: 'school-1',
          device_id: 'browser-b',
          isconnectedtruesum: 5,
          isconnectedallsum: 10,
          latencyavg: 40,
        },
        {
          giga_id_school: 'school-1',
          device_id: 'browser-old',
          isconnectedtruesum: 1,
          isconnectedallsum: 1,
          latencyavg: 30,
        },
      ]);
      mockPrismaService.connectivityPingChecksDailyAggr.findMany.mockResolvedValue(
        [],
      );
      mockPrismaService.dailycheckapp_school.findMany.mockResolvedValue([
        { user_id: 'browser-a', device_id: 'pc-1' },
        { user_id: 'browser-b', device_id: 'pc-1' },
      ]);

      await service.aggregateDailyPingData(targetDate);

      expect(prisma.dailycheckapp_school.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            user_id: { in: ['browser-a', 'browser-b', 'browser-old'] },
            device_id: { not: null },
          },
        }),
      );
      const rows = (
        prisma.connectivityPingChecksDailyAggr.createMany as jest.Mock
      ).mock.calls[0][0].data;
      expect(rows.map((row) => [row.browser_id, row.device_id])).toEqual([
        ['browser-a', 'pc-1'],
        ['browser-b', 'pc-1'],
        ['browser-old', null],
      ]);
    });

    it("should carry each app instance, and its registration's device ID", async () => {
      // browser-a's pings come from an app that sends its app instance ID;
      // browser-old's from an older one, found through browser_id instead.
      const targetDate = new Date('2025-01-01T00:00:00.000Z');
      mockPrismaService.$queryRaw.mockResolvedValue([
        {
          giga_id_school: 'school-1',
          device_id: 'browser-a',
          app_instance_id: 'instance-a',
          isconnectedtruesum: 8,
          isconnectedallsum: 10,
          latencyavg: 50,
        },
        {
          giga_id_school: 'school-1',
          device_id: 'browser-old',
          app_instance_id: null,
          isconnectedtruesum: 1,
          isconnectedallsum: 1,
          latencyavg: 30,
        },
      ]);
      mockPrismaService.connectivityPingChecksDailyAggr.findMany.mockResolvedValue(
        [],
      );
      mockPrismaService.dailycheckapp_school.findMany
        .mockResolvedValueOnce([
          { app_instance_id: 'instance-a', device_id: 'pc-1' },
        ])
        .mockResolvedValueOnce([{ user_id: 'browser-old', device_id: 'pc-2' }]);

      await service.aggregateDailyPingData(targetDate);

      expect(prisma.dailycheckapp_school.findMany).toHaveBeenNthCalledWith(1, {
        where: {
          app_instance_id: { in: ['instance-a'] },
          device_id: { not: null },
        },
        select: { app_instance_id: true, device_id: true },
      });
      const rows = (
        prisma.connectivityPingChecksDailyAggr.createMany as jest.Mock
      ).mock.calls[0][0].data;
      expect(
        rows.map((row) => [row.browser_id, row.app_instance_id, row.device_id]),
      ).toEqual([
        ['browser-a', 'instance-a', 'pc-1'],
        ['browser-old', null, 'pc-2'],
      ]);
    });

    it('should delete existing data before inserting new data', async () => {
      const targetDate = new Date('2025-01-01T00:00:00.000Z');
      const queryResult = [
        {
          giga_id_school: 'school-1',
          device_id: 'device-1',
          isconnectedtruesum: 80,
          isconnectedallsum: 100,
          latencyavg: 50,
        },
      ];
      const existingData = [{ id: 'existing-id' }];
      mockPrismaService.$queryRaw.mockResolvedValue(queryResult);
      mockPrismaService.connectivityPingChecksDailyAggr.findMany.mockResolvedValue(
        existingData,
      );

      await service.aggregateDailyPingData(targetDate);

      expect(
        prisma.connectivityPingChecksDailyAggr.deleteMany,
      ).toHaveBeenCalledWith({
        where: {
          id: {
            in: ['existing-id'],
          },
        },
      });
    });

    it('should keep the existing summary when the device ID lookup fails', async () => {
      const targetDate = new Date('2025-01-01T00:00:00.000Z');
      mockPrismaService.$queryRaw.mockResolvedValue([
        {
          giga_id_school: 'school-1',
          device_id: 'device-1',
          isconnectedtruesum: 80,
          isconnectedallsum: 100,
          latencyavg: 50,
        },
      ]);
      mockPrismaService.connectivityPingChecksDailyAggr.findMany.mockResolvedValue(
        [{ id: 'existing-id' }],
      );
      mockPrismaService.dailycheckapp_school.findMany.mockRejectedValue(
        new Error('connection lost'),
      );

      await service.aggregateDailyPingData(targetDate).catch(() => undefined);

      expect(
        prisma.connectivityPingChecksDailyAggr.deleteMany,
      ).not.toHaveBeenCalled();
    });

    it('should handle aggregation for the previous day if no date is provided', async () => {
      const queryResult = [
        {
          giga_id_school: 'school-1',
          device_id: 'device-1',
          isconnectedtruesum: 80,
          isconnectedallsum: 100,
          latencyavg: 50,
        },
      ];
      mockPrismaService.$queryRaw.mockResolvedValue(queryResult);
      mockPrismaService.connectivityPingChecksDailyAggr.findMany.mockResolvedValue(
        [],
      );

      await service.aggregateDailyPingData();

      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(
        prisma.connectivityPingChecksDailyAggr.findMany,
      ).toHaveBeenCalled();
      expect(
        prisma.connectivityPingChecksDailyAggr.createMany,
      ).toHaveBeenCalled();
    });

    it('should handle errors during aggregation', async () => {
      const error = new Error('Test Error');
      mockPrismaService.$queryRaw.mockRejectedValue(error);

      await expect(service.aggregateDailyPingData()).rejects.toThrow(error);
    });
  });

  describe('aggregateDailyEntityPingData', () => {

    it('runs after the school summary, for the same window and day', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([]);
      mockPrismaService.$executeRaw.mockResolvedValue(3);

      await service.aggregateDailyPingData(new Date('2026-11-20T10:00:00Z'));

      expect(mockPrismaService.$executeRaw).toHaveBeenCalledTimes(1);
      const [, ...values] = mockPrismaService.$executeRaw.mock.calls[0];
      expect(values).toEqual(
        expect.arrayContaining([
          new Date('2026-11-20T00:00:00.000Z'),
          new Date('2026-11-20T08:00:00.000Z'),
          new Date('2026-11-20T19:59:59.999Z'),
        ]),
      );
    });

    it('keeps the school summary when the entity summary fails', async () => {
      mockPrismaService.$queryRaw.mockResolvedValue([]);
      mockPrismaService.$executeRaw.mockRejectedValue(new Error('boom'));

      await expect(
        service.aggregateDailyPingData(new Date('2026-11-20T10:00:00Z')),
      ).resolves.toBe(0);
    });

    it('still runs when the school summary fails, then raises the school error', async () => {
      const error = new Error('school boom');
      mockPrismaService.$queryRaw.mockRejectedValue(error);
      mockPrismaService.$executeRaw.mockResolvedValue(4);

      await expect(
        service.aggregateDailyPingData(new Date('2026-11-20T10:00:00Z')),
      ).rejects.toThrow(error);
      expect(mockPrismaService.$executeRaw).toHaveBeenCalledTimes(1);
      expect(redisClient.set).toHaveBeenLastCalledWith(
        'aggregation_scheduler_status',
        'completed',
      );
    });

    it('upserts non-school pings per facility and device', async () => {
      mockPrismaService.$executeRaw.mockResolvedValue(2);

      const rows = await service.aggregateDailyEntityPingData(
        new Date('2026-11-20T08:00:00Z'),
        new Date('2026-11-20T19:59:59.999Z'),
        new Date('2026-11-20T00:00:00Z'),
      );

      expect(rows).toBe(2);
      const sql = sqlOf(mockPrismaService.$executeRaw.mock.calls[0]);
      expect(sql).toContain('ft.code IN (');
      const [strings, ...values] = mockPrismaService.$executeRaw.mock.calls[0];
      expect(Prisma.sql(strings, ...values).values).toContain('health');
      expect(sql).toContain('p.giga_id_health IS NOT NULL');
      // The day is bound as UTC, whatever the session TimeZone.
      expect(sql).toContain("(?::timestamptz AT TIME ZONE 'UTC')");
      expect(sql).toContain('updated_at = CURRENT_TIMESTAMP');
      expect(sql).toContain(
        "COALESCE(p.app_instance_id, 'registration:' || p.registration_id::text, p.browser_id, 'unknown')",
      );
      expect(sql).toContain(
        'ON CONFLICT (timestamp_date, facility_type_id, giga_id, device_key)',
      );
    });
  });

  describe('getEntityPingRecords', () => {
    const query = { from: '2026-11-01', to: '2026-11-30' } as any;
    const row = {
      id: 7,
      timestamp_date: new Date('2026-11-20T00:00:00Z'),
      facility_type_id: 2,
      giga_id: 'hf-1',
      country_code: 'KE',
      device_key: 'registration:42',
      registration_id: BigInt(42),
      app_instance_id: null,
      is_connected_true: 9,
      is_connected_all: 10,
      uptime: 90,
      unloaded_latency_avg: 21.5,
      created_at: new Date('2026-11-20T09:00:00Z'),
      updated_at: new Date('2026-11-20T21:00:00Z'),
    };

    beforeEach(() => {
      mockPrismaService.facility_type.findUnique.mockResolvedValue({
        id: 2,
        code: 'health',
      });
      mockPrismaService.connectivityPingChecksDailyAggrEntity.count.mockResolvedValue(1);
      mockPrismaService.connectivityPingChecksDailyAggrEntity.findMany.mockResolvedValue([row]);
    });

    it('returns the health rows with the /records meta', async () => {
      (redisClient.get as jest.Mock).mockImplementation(async (key: string) =>
        key === 'aggregation_scheduler_status' ? 'on_going' : '2026-11-20T21:00:00Z',
      );

      const result = await service.getEntityPingRecords({
        ...query,
        page: 2,
        pageSize: 50,
      });

      expect(
        mockPrismaService.connectivityPingChecksDailyAggrEntity.findMany,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            facility_type_id: 2,
            timestamp_date: {
              gte: new Date('2026-11-01'),
              lte: new Date('2026-11-30'),
            },
          },
          skip: 50,
          take: 50,
        }),
      );
      expect(result.meta).toEqual({
        page: 2,
        pageSize: 50,
        total: 1,
        aggregationSchedulerStatus: 'on_going',
        aggregationSchedulerLastRunTime: '2026-11-20T21:00:00Z',
      });
      expect(result.data[0]).toEqual(
        expect.objectContaining({
          entity_type: 'health',
          giga_id: 'hf-1',
          registration_id: '42',
          uptime: 90,
          updated_at: new Date('2026-11-20T21:00:00Z'),
        }),
      );
    });

    it('filters by giga_id and by country, resolved from its ISO3 code', async () => {
      mockPrismaService.country.findFirst.mockResolvedValue({ code: 'KE' });

      await service.getEntityPingRecords({
        ...query,
        giga_id: '  hf-1 ',
        country_iso3_code: 'ken',
      });

      const { where } =
        mockPrismaService.connectivityPingChecksDailyAggrEntity.findMany.mock.calls[0][0];
      expect(where.giga_id).toBe('hf-1');
      expect(where.country_code).toBe('KE');
    });

    it('rejects facility types it has no summary for', async () => {
      await expect(
        service.getEntityPingRecords({ ...query, entity_type: 'clinic' }),
      ).rejects.toThrow('entity_type must be one of: school, health');
      expect(mockPrismaService.facility_type.findUnique).not.toHaveBeenCalled();

      await service.getEntityPingRecords({ ...query, entity_type: ' HEALTH ' });
      expect(mockPrismaService.facility_type.findUnique).toHaveBeenCalledWith({
        where: { code: 'health' },
      });
    });

    describe('entity_type=school', () => {
      const schoolRow = {
        id: 3,
        timestamp_date: new Date('2026-11-20T00:00:00Z'),
        giga_id_school: 'sch-1',
        browser_id: 'registration:77',
        device_id: 'dev-1',
        app_instance_id: null,
        is_connected_true: 4,
        is_connected_all: 5,
        uptime: 80,
        unloaded_latency_avg: 12,
        created_at: new Date('2026-11-20T21:00:00Z'),
        country_code: 'KE',
      };

      beforeEach(() => {
        mockPrismaService.facility_type.findUnique.mockResolvedValue({
          id: 1,
          code: 'school',
        });
        mockPrismaService.$queryRaw
          .mockResolvedValueOnce([{ total: BigInt(1) }])
          .mockResolvedValueOnce([schoolRow]);
      });

      it('reads the school summary in the same shape', async () => {
        const result = await service.getEntityPingRecords({
          ...query,
          entity_type: 'school',
        });

        const sql = sqlOf(mockPrismaService.$queryRaw.mock.calls[1]);
        expect(sql).toContain('FROM connectivity_ping_checks_daily_aggr a');
        expect(
          mockPrismaService.connectivityPingChecksDailyAggrEntity.findMany,
        ).not.toHaveBeenCalled();
        expect(result.meta.total).toBe(1);
        expect(result.data[0]).toEqual(
          expect.objectContaining({
            entity_type: 'school',
            giga_id: 'sch-1',
            country_code: 'KE',
            device_key: 'registration:77',
            device_id: 'dev-1',
            registration_id: '77',
            uptime: 80,
            updated_at: schoolRow.created_at,
          }),
        );
      });

      it('filters by the lowercased giga id and by the school country', async () => {
        mockPrismaService.country.findFirst.mockResolvedValue({ code: 'KE' });

        await service.getEntityPingRecords({
          ...query,
          entity_type: 'school',
          giga_id: ' SCH-1 ',
          country_iso3_code: 'KEN',
          page: 3,
          pageSize: 20,
        });

        const call = mockPrismaService.$queryRaw.mock.calls[1];
        const { sql, values } = Prisma.sql(call[0], ...call.slice(1));
        expect(sql).toContain('a.giga_id_school = ?');
        expect(sql).toContain('s.country_code = ?');
        expect(values).toEqual(expect.arrayContaining(['sch-1', 'KE', 20, 40]));
      });
    });

    it('rejects a country code with LIKE wildcards without looking it up', async () => {
      for (const country_iso3_code of ['K%N', 'K_N', 'KENYA']) {
        await expect(
          service.getEntityPingRecords({ ...query, country_iso3_code }),
        ).rejects.toThrow(BadRequestException);
      }
      expect(mockPrismaService.country.findFirst).not.toHaveBeenCalled();
    });

    it('rejects an unknown country and missing dates', async () => {
      mockPrismaService.country.findFirst.mockResolvedValue(null);
      await expect(
        service.getEntityPingRecords({ ...query, country_iso3_code: 'XXX' }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.getEntityPingRecords({ from: 'nope', to: '2026-11-30' } as any),
      ).rejects.toThrow('from and to both are required');
    });
  });
});
