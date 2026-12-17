import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import {
  WHITELIST_REPORT_TOKEN_HEADER,
  WhitelistReport,
} from '../whitelist-report/whitelist-report.controller';
import {
  MAX_TEST_SCHOOLS,
  TestSchool,
  WhitelistedCountry,
  WhitelistReportService,
} from '../whitelist-report/whitelist-report.service';
import { APP_COUNTRIES, AppCountry, appCountry } from './app-countries';

/** Settings that connect this portal to the staging backend. Both optional. */
export const STAGING_URL_ENV = 'ADMIN_PORTAL_STAGING_URL';
export const STAGING_TOKEN_ENV = 'ADMIN_PORTAL_STAGING_TOKEN';
const STAGING_TIMEOUT_MS = 15_000;
/** Far above a real answer (about 200 KB for 1,300 test schools). */
const MAX_STAGING_BYTES = 5_000_000;
const MAX_COUNTRIES = 1_000;
/** How long a good answer from staging is reused, so page views don't each scan staging. */
const STAGING_CACHE_MS = 60_000;

export interface StagingWhitelistDto {
  /** False when staging is not connected or did not answer. */
  available: boolean;
  /** Why staging is missing, in words for the page. */
  problem?: string;
  countries: WhitelistedCountry[];
  testSchools: TestSchool[];
}

export interface AdminWhitelistDto {
  /** Every country people can pick in the app, whitelisted or not. */
  appCountries: readonly AppCountry[];
  production: { countries: WhitelistedCountry[] };
  staging: StagingWhitelistDto;
}

export interface WhitelistResultDto {
  /** False when the country was already whitelisted, so nothing changed. */
  added: boolean;
  country: WhitelistedCountry;
}

/** Keeps two admins pressing Whitelist at once from adding a country twice. */
const WHITELIST_LOCK_KEY = 70_514_021;

/**
 * The Countries page: where the app is whitelisted on this server
 * (production) and on staging, plus staging's test schools. Staging is read
 * server-side, so its address and token never reach the browser.
 */
@Injectable()
export class AdminWhitelistService {
  private readonly logger = new Logger(AdminWhitelistService.name);
  private cached: {
    key: string;
    at: number;
    value: StagingWhitelistDto;
  } | null = null;

  constructor(
    private readonly http: HttpService,
    private readonly report: WhitelistReportService,
    private readonly prisma: PrismaService,
  ) {}

  async overview(
    env: NodeJS.ProcessEnv = process.env,
  ): Promise<AdminWhitelistDto> {
    const [countries, staging] = await Promise.all([
      this.report.countries(),
      this.staging(env),
    ]);
    return { appCountries: APP_COUNTRIES, production: { countries }, staging };
  }

  /**
   * Whitelists a country on this server (production) so people there can use
   * the app. Only ever adds: there is no way to remove a country from here.
   * Whitelisting a country that is already whitelisted changes nothing.
   */
  async whitelist(
    code: string,
    actorEmail: string,
  ): Promise<WhitelistResultDto> {
    const country = appCountry(code);
    if (!country) {
      throw new BadRequestException(
        'That is not a country people can pick in the app.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${WHITELIST_LOCK_KEY})`;

      const existing = await tx.dailycheckapp_country.findFirst({
        where: { code: { equals: country.code, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existing) return { added: false };

      // The whitelist row points at Meter's own country row, as the app expects.
      const meterCountry = await tx.country.findFirst({
        where: { code: { equals: country.code, mode: 'insensitive' } },
        select: { id: true, iso3_format: true },
      });
      if (!meterCountry) {
        throw new ConflictException(
          `${country.name} is not set up in Giga Meter's country list yet, so it can't be whitelisted here. Ask the Giga Meter developers to add it.`,
        );
      }

      await tx.dailycheckapp_country.create({
        data: {
          code: country.code,
          name: country.name,
          created: new Date().toISOString().slice(0, 10),
          country_id: meterCountry.id.toString(),
          code_iso3: meterCountry.iso3_format?.trim() || country.iso3,
        },
      });
      return { added: true };
    });

    if (result.added) {
      this.logger.log(
        `${actorEmail} whitelisted ${country.code} (${country.name}) on this server`,
      );
    }
    const whitelisted = (await this.report.countries()).find(
      (entry) => entry.code === country.code,
    );
    return {
      added: result.added,
      country: whitelisted ?? {
        code: country.code,
        name: country.name,
        whitelistedOn: null,
      },
    };
  }

  private async staging(env: NodeJS.ProcessEnv): Promise<StagingWhitelistDto> {
    const url = env[STAGING_URL_ENV]?.trim().replace(/\/+$/, '');
    const token = env[STAGING_TOKEN_ENV]?.trim();
    if (!url || !token) {
      return missing('Staging is not connected to this portal yet.');
    }
    if (!isSafeAddress(url)) {
      return missing('The staging address must start with https://.');
    }

    const key = `${url} ${token}`;
    if (
      this.cached?.key === key &&
      Date.now() - this.cached.at < STAGING_CACHE_MS
    ) {
      return this.cached.value;
    }

    try {
      const { data } = await firstValueFrom(
        this.http.get<WhitelistReport>(`${url}/api/v1/whitelist-report`, {
          headers: { [WHITELIST_REPORT_TOKEN_HEADER]: token },
          timeout: STAGING_TIMEOUT_MS,
          // The whole call, including a slow answer, not just the wait for it.
          signal: AbortSignal.timeout(STAGING_TIMEOUT_MS),
          // A redirect would carry the token to wherever it points.
          maxRedirects: 0,
          maxContentLength: MAX_STAGING_BYTES,
        }),
      );
      if (
        !Array.isArray(data?.countries) ||
        !Array.isArray(data?.testSchools)
      ) {
        throw new Error('unexpected answer');
      }
      const value: StagingWhitelistDto = {
        available: true,
        countries: data.countries
          .slice(0, MAX_COUNTRIES)
          .map(cleanCountry)
          .filter(Boolean),
        testSchools: data.testSchools
          .slice(0, MAX_TEST_SCHOOLS)
          .map(cleanSchool)
          .filter(Boolean),
      };
      this.cached = { key, at: Date.now(), value };
      return value;
    } catch (error) {
      const status = error?.response?.status;
      this.logger.warn(
        `Could not read staging's whitelist: ${status ?? error?.message ?? error}`,
      );
      return missing('Could not reach staging. Try again in a minute.');
    }
  }
}

/** https only, except a local backend while developing. */
function isSafeAddress(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === 'https:' ||
      (protocol === 'http:' && ['localhost', '127.0.0.1'].includes(hostname))
    );
  } catch {
    return false;
  }
}

function missing(problem: string): StagingWhitelistDto {
  return { available: false, problem, countries: [], testSchools: [] };
}

/** Keeps only the fields the page shows, so nothing else is passed on. */
function cleanCountry(value: any): WhitelistedCountry | null {
  if (typeof value?.code !== 'string' || !value.code.trim()) return null;
  return {
    code: value.code.trim().toUpperCase(),
    name: typeof value.name === 'string' ? value.name : value.code,
    whitelistedOn:
      typeof value.whitelistedOn === 'string' ? value.whitelistedOn : null,
  };
}

function cleanSchool(value: any): TestSchool | null {
  if (typeof value?.countryCode !== 'string') return null;
  if (typeof value?.schoolId !== 'string' || !value.schoolId) return null;
  return {
    countryCode: value.countryCode.trim().toUpperCase(),
    schoolId: value.schoolId,
    name: typeof value.name === 'string' ? value.name : '',
    gigaId: typeof value.gigaId === 'string' ? value.gigaId : null,
  };
}
