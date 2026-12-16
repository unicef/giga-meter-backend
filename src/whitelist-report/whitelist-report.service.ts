import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** A country the app lets people pick, with the day it was whitelisted. */
export interface WhitelistedCountry {
  code: string;
  name: string;
  /** YYYY-MM-DD, or null when the row has no date. */
  whitelistedOn: string | null;
}

/** A school ID that testers can use instead of a real school. */
export interface TestSchool {
  countryCode: string;
  schoolId: string;
  name: string;
  gigaId: string | null;
}

/** Most test schools one answer will list. */
export const MAX_TEST_SCHOOLS = 5000;

/**
 * Reads this server's own whitelist (dailycheckapp_country) and its test
 * schools. Used by the admin portal's Countries page.
 */
@Injectable()
export class WhitelistReportService {
  constructor(private readonly prisma: PrismaService) {}

  /** One entry per country code, sorted by name. */
  async countries(): Promise<WhitelistedCountry[]> {
    const rows = await this.prisma.dailycheckapp_country.findMany({
      select: { code: true, name: true, created: true, created_at: true },
    });

    const byCode = new Map<string, WhitelistedCountry>();
    for (const row of rows) {
      const code = row.code?.trim().toUpperCase();
      if (!code) continue;
      const entry: WhitelistedCountry = {
        code,
        name: row.name?.trim() || code,
        whitelistedOn: dayOf(row.created_at, row.created),
      };
      const seen = byCode.get(code);
      // A country listed twice keeps its earliest date.
      if (!seen || earlier(entry.whitelistedOn, seen.whitelistedOn)) {
        byCode.set(code, entry);
      }
    }
    return [...byCode.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Live schools whose school ID contains "test", e.g. FijiTestSchool1.
   * k6 load-test schools are left out.
   */
  async testSchools(): Promise<TestSchool[]> {
    const rows = await this.prisma.school.findMany({
      where: {
        deleted: null,
        AND: [
          { external_id: { contains: 'test', mode: 'insensitive' } },
          {
            NOT: { external_id: { contains: 'loadtest', mode: 'insensitive' } },
          },
        ],
      },
      select: {
        country_code: true,
        external_id: true,
        name: true,
        giga_id_school: true,
      },
      orderBy: [{ country_code: 'asc' }, { external_id: 'asc' }],
      take: MAX_TEST_SCHOOLS,
    });

    return rows
      .filter((row) => row.country_code && row.external_id)
      .map((row) => ({
        countryCode: row.country_code.trim().toUpperCase(),
        schoolId: row.external_id,
        name: row.name ?? '',
        gigaId: row.giga_id_school ?? null,
      }));
  }
}

function dayOf(createdAt: Date | null, created: string | null): string | null {
  if (createdAt && !Number.isNaN(createdAt.getTime())) {
    return createdAt.toISOString().slice(0, 10);
  }
  const match = created?.match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

function earlier(a: string | null, b: string | null): boolean {
  if (!a) return false;
  return !b || a < b;
}
