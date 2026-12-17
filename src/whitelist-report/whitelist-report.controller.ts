import {
  Controller,
  Get,
  Headers,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { createHash, timingSafeEqual } from 'crypto';
import { Public } from '../common/public.decorator';
import {
  TestSchool,
  WhitelistedCountry,
  WhitelistReportService,
} from './whitelist-report.service';

export const WHITELIST_REPORT_TOKEN_ENV = 'WHITELIST_REPORT_TOKEN';
export const WHITELIST_REPORT_TOKEN_HEADER = 'x-whitelist-report-token';
const MIN_TOKEN_LENGTH = 32;
const PATH = 'api/v1/whitelist-report';

/**
 * The answer while the report is switched off: the same as for a path that
 * does not exist, and kept out of Sentry (see common.filter.ts).
 */
export class WhitelistReportOffException extends NotFoundException {
  constructor() {
    super(`Cannot GET /${PATH}`);
  }
}

export interface WhitelistReport {
  countries: WhitelistedCountry[];
  testSchools: TestSchool[];
}

/**
 * This server's whitelist and test schools, for another server's admin
 * portal (production's portal reads staging through this). Off unless
 * WHITELIST_REPORT_TOKEN is set; callers send the same value in the
 * x-whitelist-report-token header. @Public() skips the app API-key guards.
 */
@Public()
@ApiExcludeController()
@Controller(PATH)
export class WhitelistReportController {
  constructor(private readonly report: WhitelistReportService) {}

  @Get()
  async get(
    @Headers(WHITELIST_REPORT_TOKEN_HEADER) token?: string,
  ): Promise<WhitelistReport> {
    const expected = process.env[WHITELIST_REPORT_TOKEN_ENV]?.trim();
    if (!expected || expected.length < MIN_TOKEN_LENGTH) {
      throw new WhitelistReportOffException();
    }
    if (!token || !sameSecret(token.trim(), expected)) {
      throw new UnauthorizedException('Wrong or missing token.');
    }
    const [countries, testSchools] = await Promise.all([
      this.report.countries(),
      this.report.testSchools(),
    ]);
    return { countries, testSchools };
  }
}

/** Compares two secrets in constant time, whatever their lengths. */
function sameSecret(given: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
