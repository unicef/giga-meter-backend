import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { FeatureFlagService } from './feature-flag.service';
import { PrismaService } from '../../prisma/prisma.service';
import { Public } from 'src/common/public.decorator';
import { normalizeGigaId } from 'src/utility/utility';

/**
 * The flag the app checks before it stores a ping. The v1 school endpoint
 * (GET /api/v1/schools/features_flags/:giga_id) sends it as true unless the
 * school has it set to false, and v2 installs need the same default: without
 * it the app stores no pings at all.
 */
export const PING_SERVICE_FLAG = 'pingService';

/**
 * GET /api/v2/feature-flags — facility-agnostic flags keyed on
 * installation_id. This is the remote kill-switch for the un-updatable
 * fleet, so it must stay liberal and always-available:
 *   - works BEFORE any registration exists (returns global defaults),
 *   - never 4xxs for an unknown installation_id,
 *   - returns the flags flat (no wrapper), per the v2 client contract,
 *   - always includes pingService (see PING_SERVICE_FLAG).
 */
@Public()
@ApiTags('Feature Flags V2')
@Controller('api/v2/feature-flags')
export class FeatureFlagPublicV2Controller {
  constructor(
    private readonly featureFlagService: FeatureFlagService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Resolve all feature flags for an installation (works pre-registration)',
  })
  @ApiQuery({ name: 'installation_id', required: false, type: String })
  @ApiQuery({ name: 'country_code', required: false, type: String })
  @ApiQuery({ name: 'giga_id_school', required: false, type: String })
  @ApiResponse({
    status: 200,
    description: 'Flat map of flag key → enabled',
    schema: { type: 'object', additionalProperties: { type: 'boolean' } },
  })
  async resolveForInstallation(
    @Query('installation_id') installationId?: string,
    @Query('country_code') countryCode?: string,
    @Query('giga_id_school') gigaIdSchool?: string,
  ): Promise<Record<string, boolean>> {
    // Enrich the context from the registration when we can; stay silent when
    // we can't — flags must resolve even for unknown installs.
    if (installationId && (!countryCode || !gigaIdSchool)) {
      const registration = await this.prisma.registration.findFirst({
        where: { installation_id: installationId },
        orderBy: { id: 'desc' },
        select: { country_code: true, giga_id_school: true },
      });
      if (registration) {
        countryCode = countryCode ?? registration.country_code ?? undefined;
        gigaIdSchool = gigaIdSchool ?? registration.giga_id_school ?? undefined;
      }
    }

    const flags = await this.featureFlagService.resolveAll({
      countryCode,
      gigaIdSchool,
    });
    // A pingService flag in the flag table, with its overrides, wins.
    if (!(PING_SERVICE_FLAG in flags)) {
      flags[PING_SERVICE_FLAG] = await this.schoolPingService(gigaIdSchool);
    }
    return flags;
  }

  /**
   * pingService the way the v1 school endpoint resolves it: on, unless the
   * school's own feature_flags turn it off. Installs that are not schools
   * have no such setting, so they get it on.
   */
  private async schoolPingService(gigaIdSchool?: string): Promise<boolean> {
    if (!gigaIdSchool) return true;
    const school = await this.prisma.school.findFirst({
      where: { giga_id_school: normalizeGigaId(gigaIdSchool) },
      select: { feature_flags: true },
      orderBy: { id: 'asc' },
    });
    const schoolFlags = school?.feature_flags as Record<string, unknown> | null;
    return schoolFlags?.[PING_SERVICE_FLAG] !== false;
  }
}
