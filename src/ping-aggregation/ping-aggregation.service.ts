import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Prisma } from '@prisma/client';
import {
  GetEntityPingRecordsQueryDto,
  GetRawPingConnectivityDto,
  GetRawPingsQueryDto,
} from './ping-aggregation.dto';
import { plainToInstance } from 'class-transformer';
import redisClient from 'src/utils/redis.client';
import { normalizeGigaId, normalizeHealthId } from 'src/utility/utility';
import {
  toV1PingRecord,
  v1SchoolScope,
  V1_SCHOOL_SCOPE_SQL,
} from '../common/facility-scope';

/**
 * Device key for the daily aggregate. v1 pings carry the app's browser_id;
 * v2 pings do not, so they are grouped by their registration instead of all
 * collapsing into one (school, NULL) bucket.
 */
const DEVICE_ID_SQL = Prisma.sql`COALESCE(browser_id, 'registration:' || registration_id::text)`;

/**
 * Facility types the entity daily aggregate covers. Each needs its Giga ID
 * column in the aggregation SQL; health pings carry it in giga_id_health.
 */
export const ENTITY_FACILITY_TYPES = ['health'];

/**
 * Device key for the entity daily aggregate: the app instance when the ping
 * carries one, else its registration, else the browser id.
 */
const ENTITY_DEVICE_KEY_SQL = Prisma.sql`COALESCE(p.app_instance_id, 'registration:' || p.registration_id::text, p.browser_id, 'unknown')`;

@Injectable()
export class PingAggregationService {
  private readonly logger = new Logger(PingAggregationService.name);
  constructor(private prisma: PrismaService) {}
  async getRawPings(query: GetRawPingsQueryDto) {
    try {
      const { giga_id_school, from, to, page, pageSize } = query;
      const aggregationSchedulerLastRunTime =
        (await redisClient.get('aggregation_scheduler_last_run_time')) ||
        'not_found';
      const aggregationSchedulerStatus =
        (await redisClient.get('aggregation_scheduler_status')) === 'on_going'
          ? 'on_going'
          : 'completed';

      const where: Prisma.ConnectivityPingChecksDailyAggrWhereInput = {};
      if (giga_id_school) where.giga_id_school = normalizeGigaId(giga_id_school);

      if (!isNaN(new Date(from).getTime()) && !isNaN(new Date(to).getTime()))
        where.timestamp_date = {
          ...(from && { gte: new Date(from) }),
          ...(to && { lte: new Date(to) }),
        };
      else throw new Error('from and to both are required');
      const total = await this.prisma.connectivityPingChecksDailyAggr.count({
        where,
      });
      const data = await this.prisma.connectivityPingChecksDailyAggr.findMany({
        where,
        orderBy: { timestamp_date: 'desc' },
        ...(page && pageSize
          ? { skip: (page - 1) * pageSize, take: parseInt(pageSize.toString()) }
          : {}),
      });

      return {
        meta: {
          page,
          pageSize,
          total,
          aggregationSchedulerStatus,
          aggregationSchedulerLastRunTime,
        },
        data,
      };
    } catch (error) {
      this.logger.error(error);
      throw error;
    }
  }

  async aggregateDailyPingData(targetDateObj?: Date | undefined) {
    try {
      await redisClient.set('aggregation_scheduler_status', 'on_going');
      await redisClient.set(
        'aggregation_scheduler_last_run_time',
        new Date().toISOString(),
      );
      const base = targetDateObj || new Date();
      if (!targetDateObj) {
        base.setUTCDate(base.getUTCDate()); //use base.getUTCDate()-1 for previous day
      }
      const utcYear = base.getUTCFullYear();
      const utcMonth = base.getUTCMonth();
      const utcDate = base.getUTCDate();

      const start = new Date(Date.UTC(utcYear, utcMonth, utcDate, 8, 0, 0, 0));
      const insertStart = new Date(
        Date.UTC(utcYear, utcMonth, utcDate, 0, 0, 0, 0),
      );
      const end = new Date(
        Date.UTC(utcYear, utcMonth, utcDate, 19, 59, 59, 999),
      );

      this.logger.log(
        `Starting aggregation for ${start.toISOString()} and end ${end.toISOString()}`,
      );

      // Schools and the other facility types are summarised independently:
      // a failure in one must not skip or undo the other. A school failure
      // is still raised once the facility summary has run.
      let schoolError: unknown = null;
      let totalDevicesProcessed = 0;
      try {
        totalDevicesProcessed = await this.aggregateDailySchoolPingData(
          start,
          end,
          insertStart,
        );
      } catch (error) {
        schoolError = error;
      }

      try {
        const entityRows = await this.aggregateDailyEntityPingData(
          start,
          end,
          insertStart,
        );
        this.logger.log(`Entity aggregation complete: ${entityRows} rows.`);
      } catch (error) {
        this.logger.error(`Entity ping aggregation failed: ${error?.message}`);
      }

      if (schoolError) throw schoolError;
      return totalDevicesProcessed;
    } catch (error) {
      this.logger.error(error);
      throw error;
    } finally {
      await redisClient.set('aggregation_scheduler_status', 'completed');
    }
  }

  /**
   * Daily summary of the school pings in [start, end], stored under
   * `insertStart` in connectivity_ping_checks_daily_aggr. Returns the number
   * of devices.
   */
  private async aggregateDailySchoolPingData(
    start: Date,
    end: Date,
    insertStart: Date,
  ): Promise<number> {
    let offset = 0;
    const limit = 500;
    let totalDevicesProcessed = 0;
    let data: any[] = [];

    do {
      data = await this.prisma.$queryRaw<
        any[]
      >`SELECT giga_id_school, ${DEVICE_ID_SQL} as device_id, 
    SUM( CASE WHEN is_connected = TRUE THEN 1 ELSE 0 END ) AS isConnectedTrueSum,
     count(DISTINCT app_local_uuid) as isConnectedAllSum, AVG(latency) AS latencyAvg,
     MAX(app_instance_id) AS app_instance_id
     FROM connectivity_ping_checks ${Prisma.sql`where timestamp BETWEEN ${start} AND ${end}`}
     AND giga_id_school IS NOT NULL AND ${V1_SCHOOL_SCOPE_SQL}
     GROUP BY giga_id_school, device_id order by giga_id_school asc LIMIT ${limit} OFFSET ${offset}`;

      if (data.length === 0) break;

      // Looked up before the delete below, so a failure here leaves the
      // existing summary rows in place. By app instance first; by
      // browser_id for pings from older apps, which send no app instance.
      const deviceIdsByInstance = await this.deviceIdsForInstances(
        data.map((item) => item.app_instance_id),
      );
      const deviceIds = await this.deviceIdsFor(
        data.map((item) => item.device_id),
      );

      // To ensure idempotency, we check for and delete any existing aggregated data
      // for the target date and the specific school/device combinations before inserting
      // the new aggregations. This prevents duplicate records if the job is run multiple times.
      const existingData =
        await this.prisma.connectivityPingChecksDailyAggr.findMany({
          where: {
            timestamp_date: insertStart,
            giga_id_school: {
              in: [...new Set(data.map((item) => item.giga_id_school))],
            },
            browser_id: {
              in: [...new Set(data.map((item) => item.device_id))],
            },
          },
          select: {
            id: true,
          },
        });
      if (existingData.length > 0) {
        await this.prisma.connectivityPingChecksDailyAggr.deleteMany({
          where: {
            id: {
              in: existingData.map((item) => item.id),
            },
          },
        });
      }
      const insertData: any[] = [];
      for (const record of data) {
        const is_connected_true = Number(record.isconnectedtruesum) || 0;
        const is_connected_all = Number(record.isconnectedallsum) || 1;
        const uptime = (is_connected_true / is_connected_all) * 100 || 0.0;
        insertData.push({
          timestamp_date: insertStart,
          giga_id_school: record.giga_id_school,
          browser_id: record.device_id || null,
          app_instance_id: record.app_instance_id || null,
          device_id:
            deviceIdsByInstance.get(record.app_instance_id) ??
            deviceIds.get(record.device_id) ??
            null,
          is_connected_true,
          is_connected_all,
          uptime,
          unloaded_latency_avg: record.latencyavg || 0.0,
        });
      }
      if (insertData.length > 0) {
        await this.prisma.connectivityPingChecksDailyAggr.createMany({
          data: insertData,
          skipDuplicates: true,
        });
      }

      totalDevicesProcessed += data.length;
      offset += limit;
    } while (data.length === limit);

    this.logger.log(
      `Aggregation complete for ${totalDevicesProcessed} devices.`,
    );
    return totalDevicesProcessed;
  }

  /**
   * Daily summary of the pings of facilities other than schools (health
   * today), in the same window as the school summary, one row per facility
   * and device. Upserts on (day, facility type, giga id, device), so running
   * it again for a day refreshes that day's rows instead of duplicating them.
   * `day` is stored as UTC: timestamp_date has no time zone, and a bound Date
   * would otherwise be converted with the session's TimeZone, unlike the
   * school summary, which Prisma writes in UTC. Returns the number of rows
   * written.
   */
  async aggregateDailyEntityPingData(
    start: Date,
    end: Date,
    day: Date,
  ): Promise<number> {
    return this.prisma.$executeRaw`
      INSERT INTO connectivity_ping_checks_daily_aggr_entity (
        timestamp_date, facility_type_id, giga_id, country_code, device_key,
        registration_id, app_instance_id, is_connected_true, is_connected_all,
        uptime, unloaded_latency_avg
      )
      SELECT
        (${day}::timestamptz AT TIME ZONE 'UTC'), g.facility_type_id, g.giga_id,
        CASE WHEN g.entity_type = 'health' THEN (
          SELECT h.country_code FROM health h
          WHERE h.health_id_giga = g.giga_id
          ORDER BY (h.deleted IS NULL) DESC, h.id DESC
          LIMIT 1
        ) END,
        g.device_key, g.registration_id, g.app_instance_id,
        g.connected, g.all_pings,
        (g.connected::double precision / g.all_pings) * 100,
        g.latency_avg
      FROM (
        SELECT
          p.facility_type_id,
          ft.code AS entity_type,
          p.giga_id_health AS giga_id,
          ${ENTITY_DEVICE_KEY_SQL} AS device_key,
          MAX(p.registration_id) AS registration_id,
          MAX(p.app_instance_id) AS app_instance_id,
          SUM(CASE WHEN p.is_connected THEN 1 ELSE 0 END)::int AS connected,
          GREATEST(COUNT(DISTINCT p.app_local_uuid), 1)::int AS all_pings,
          AVG(p.latency) AS latency_avg
        FROM connectivity_ping_checks p
        JOIN facility_type ft ON ft.id = p.facility_type_id
        WHERE p.timestamp BETWEEN ${start} AND ${end}
          AND ft.code IN (${Prisma.join(ENTITY_FACILITY_TYPES)})
          AND p.giga_id_health IS NOT NULL
        GROUP BY p.facility_type_id, ft.code, p.giga_id_health, device_key
      ) g
      ON CONFLICT (timestamp_date, facility_type_id, giga_id, device_key)
      DO UPDATE SET
        country_code = EXCLUDED.country_code,
        registration_id = EXCLUDED.registration_id,
        app_instance_id = EXCLUDED.app_instance_id,
        is_connected_true = EXCLUDED.is_connected_true,
        is_connected_all = EXCLUDED.is_connected_all,
        uptime = EXCLUDED.uptime,
        unloaded_latency_avg = EXCLUDED.unloaded_latency_avg,
        updated_at = CURRENT_TIMESTAMP`;
  }

  /**
   * The daily ping summaries of facilities other than schools, for
   * GET /api/v1/ping-aggregation/entity-records. Same paging and meta as
   * GET /records.
   */
  async getEntityPingRecords(query: GetEntityPingRecordsQueryDto) {
    const { entity_type, giga_id, country_iso3_code, from, to } = query;
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 100;

    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      throw new BadRequestException('from and to both are required');
    }

    const code = (entity_type ?? 'health').trim().toLowerCase();
    const accepted = ['school', ...ENTITY_FACILITY_TYPES];
    const facilityType = accepted.includes(code)
      ? await this.prisma.facility_type.findUnique({ where: { code } })
      : null;
    if (!facilityType) {
      throw new BadRequestException(
        `entity_type must be one of: ${accepted.join(', ')}; got "${code}"`,
      );
    }

    let countryCode: string | undefined;
    if (country_iso3_code) {
      // Letters only: an insensitive `equals` is an ILIKE, where % and _
      // would match some other country.
      const iso3 = country_iso3_code.trim();
      const country = /^[A-Za-z]{3}$/.test(iso3)
        ? await this.prisma.country.findFirst({
            where: { iso3_format: { equals: iso3, mode: 'insensitive' } },
            select: { code: true },
          })
        : null;
      if (!country) {
        throw new BadRequestException(
          `Unknown country_iso3_code "${country_iso3_code}"`,
        );
      }
      countryCode = country.code;
    }

    const aggregationSchedulerLastRunTime =
      (await redisClient.get('aggregation_scheduler_last_run_time')) ||
      'not_found';
    const aggregationSchedulerStatus =
      (await redisClient.get('aggregation_scheduler_status')) === 'on_going'
        ? 'on_going'
        : 'completed';

    const meta = {
      page,
      pageSize,
      aggregationSchedulerStatus,
      aggregationSchedulerLastRunTime,
    };

    if (facilityType.code === 'school') {
      return this.getSchoolPingRecords(
        { fromDate, toDate, giga_id, countryCode, page, pageSize },
        meta,
      );
    }

    const where: Prisma.ConnectivityPingChecksDailyAggrEntityWhereInput = {
      facility_type_id: facilityType.id,
      timestamp_date: { gte: fromDate, lte: toDate },
    };
    if (giga_id) where.giga_id = normalizeHealthId(giga_id);
    if (countryCode) where.country_code = countryCode;

    const [total, rows] = await Promise.all([
      this.prisma.connectivityPingChecksDailyAggrEntity.count({ where }),
      this.prisma.connectivityPingChecksDailyAggrEntity.findMany({
        where,
        orderBy: [{ timestamp_date: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      meta: { ...meta, total },
      data: rows.map((row) => ({
        id: row.id,
        timestamp_date: row.timestamp_date,
        entity_type: facilityType.code,
        giga_id: row.giga_id,
        country_code: row.country_code,
        device_key: row.device_key,
        device_id: null,
        registration_id: row.registration_id?.toString() ?? null,
        app_instance_id: row.app_instance_id,
        is_connected_true: row.is_connected_true,
        is_connected_all: row.is_connected_all,
        uptime: row.uptime,
        unloaded_latency_avg: row.unloaded_latency_avg,
        created_at: row.created_at,
        updated_at: row.updated_at,
      })),
    };
  }

  /**
   * entity_type=school: the rows of the school summary
   * (connectivity_ping_checks_daily_aggr, the table GET /records reads),
   * in the same shape as the other facility types. The country comes from
   * the school master row.
   */
  private async getSchoolPingRecords(
    filter: {
      fromDate: Date;
      toDate: Date;
      giga_id?: string;
      countryCode?: string;
      page: number;
      pageSize: number;
    },
    meta: {
      page: number;
      pageSize: number;
      aggregationSchedulerStatus: string;
      aggregationSchedulerLastRunTime: string;
    },
  ) {
    const { fromDate, toDate, giga_id, countryCode, page, pageSize } = filter;
    const conditions = [
      Prisma.sql`a.timestamp_date >= ${fromDate} AND a.timestamp_date <= ${toDate}`,
    ];
    if (giga_id) {
      conditions.push(Prisma.sql`a.giga_id_school = ${normalizeGigaId(giga_id)}`);
    }
    if (countryCode) {
      conditions.push(
        Prisma.sql`EXISTS (SELECT 1 FROM school s WHERE s.giga_id_school = a.giga_id_school AND s.country_code = ${countryCode})`,
      );
    }
    const where = Prisma.join(conditions, ' AND ');

    const [[{ total }], rows] = await Promise.all([
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(*) AS total
        FROM connectivity_ping_checks_daily_aggr a
        WHERE ${where}`,
      this.prisma.$queryRaw<any[]>`
        SELECT a.*, (
          SELECT s.country_code FROM school s
          WHERE s.giga_id_school = a.giga_id_school
          ORDER BY (s.deleted IS NULL) DESC, s.id DESC
          LIMIT 1
        ) AS country_code
        FROM connectivity_ping_checks_daily_aggr a
        WHERE ${where}
        ORDER BY a.timestamp_date DESC, a.id ASC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    ]);

    return {
      meta: { ...meta, total: Number(total) },
      data: rows.map((row) => {
        const deviceKey: string = row.browser_id ?? 'unknown';
        const registration = /^registration:(\d+)$/.exec(deviceKey);
        return {
          id: row.id,
          timestamp_date: row.timestamp_date,
          entity_type: 'school',
          giga_id: row.giga_id_school,
          country_code: row.country_code ?? null,
          device_key: deviceKey,
          device_id: row.device_id ?? null,
          registration_id: registration ? registration[1] : null,
          app_instance_id: row.app_instance_id ?? null,
          is_connected_true: row.is_connected_true,
          is_connected_all: row.is_connected_all,
          uptime: row.uptime,
          unloaded_latency_avg: row.unloaded_latency_avg,
          created_at: row.created_at,
          // The school summary is rewritten, not updated, on each run.
          updated_at: row.created_at,
        };
      }),
    };
  }

  /**
   * The device ID (TECH-8828) of each app instance's registration. An
   * instance whose registration has none, or isn't stored yet, is left out.
   */
  private async deviceIdsForInstances(
    appInstanceIds: (string | null)[],
  ): Promise<Map<string, string>> {
    const ids = [...new Set(appInstanceIds.filter(Boolean))];
    const deviceIds = new Map<string, string>();
    if (ids.length === 0) {
      return deviceIds;
    }
    const registrations = await this.prisma.dailycheckapp_school.findMany({
      where: { app_instance_id: { in: ids }, device_id: { not: null } },
      select: { app_instance_id: true, device_id: true },
    });
    for (const registration of registrations ?? []) {
      deviceIds.set(registration.app_instance_id, registration.device_id);
    }
    return deviceIds;
  }

  /**
   * The device ID (TECH-8828) of each browser_id's registration, so the summary
   * can count one PC once even when several Windows users registered it. A
   * browser_id without one (registered before 2.0.4) is left out.
   */
  private async deviceIdsFor(
    browserIds: (string | null)[],
  ): Promise<Map<string, string>> {
    const ids = [...new Set(browserIds.filter(Boolean))];
    const deviceIds = new Map<string, string>();
    if (ids.length === 0) {
      return deviceIds;
    }
    const registrations = await this.prisma.dailycheckapp_school.findMany({
      where: { user_id: { in: ids }, device_id: { not: null } },
      select: { user_id: true, device_id: true },
      orderBy: { id: 'desc' },
    });
    for (const registration of registrations ?? []) {
      if (!deviceIds.has(registration.user_id)) {
        deviceIds.set(registration.user_id, registration.device_id);
      }
    }
    return deviceIds;
  }

  async getRawPingConnectivity(query: GetRawPingConnectivityDto) {
    try {
      if (!query?.size) {
        query.size = 100;
      }
      const { giga_id_school, from, to, size, page } = plainToInstance(
        GetRawPingConnectivityDto,
        query,
      );

      const where: Prisma.connectivity_ping_checksWhereInput = {
        AND: [v1SchoolScope()],
      };
      if (giga_id_school) where.giga_id_school = normalizeGigaId(giga_id_school);

      if (!isNaN(new Date(from).getTime()) && !isNaN(new Date(to).getTime())) {
        const fromDate = new Date(from);
        const toDate = new Date(to);
        fromDate.setUTCHours(0, 0, 0, 0);
        toDate.setUTCHours(23, 59, 59, 999);
        where.timestamp = {
          ...(from && { gte: fromDate }),
          ...(to && { lte: toDate }),
        };
      } else throw new BadRequestException('from and to both are required');

      const total = await this.prisma.connectivity_ping_checks.count({
        where,
      });
      const data = await this.prisma.connectivity_ping_checks.findMany({
        where,
        orderBy: { timestamp: 'desc' },
        take: size,
        skip: (page - 1) * size,
      });

      return {
        meta: { page, pageSize: size, total },
        data: data.map(toV1PingRecord),
      };
    } catch (error) {
      this.logger.log(error);
      if (error instanceof BadRequestException) throw error;

      throw new HttpException('Internal server error', error.status);
    }
  }
}
