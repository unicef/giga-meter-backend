import {
  FeatureFlagPublicV2Controller,
  PING_SERVICE_FLAG,
} from './feature-flag-public.v2.controller';

describe('FeatureFlagPublicV2Controller', () => {
  let featureFlagService: { resolveAll: jest.Mock };
  let prisma: {
    registration: { findFirst: jest.Mock };
    school: { findFirst: jest.Mock };
  };
  let controller: FeatureFlagPublicV2Controller;

  beforeEach(() => {
    featureFlagService = { resolveAll: jest.fn().mockResolvedValue({}) };
    prisma = {
      registration: { findFirst: jest.fn().mockResolvedValue(null) },
      school: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    controller = new FeatureFlagPublicV2Controller(
      featureFlagService as any,
      prisma as any,
    );
  });

  it('turns pingService on when no flag or school setting says otherwise', async () => {
    featureFlagService.resolveAll.mockResolvedValue({ ping: false, TT: true });

    const flags = await controller.resolveForInstallation('unknown-install');

    expect(flags).toEqual({ ping: false, TT: true, [PING_SERVICE_FLAG]: true });
    expect(prisma.school.findFirst).not.toHaveBeenCalled();
  });

  it('turns pingService on for a health facility install', async () => {
    prisma.registration.findFirst.mockResolvedValue({
      country_code: 'ES',
      giga_id_school: null,
    });

    const flags = await controller.resolveForInstallation('health-install');

    expect(featureFlagService.resolveAll).toHaveBeenCalledWith({
      countryCode: 'ES',
      gigaIdSchool: undefined,
    });
    expect(flags[PING_SERVICE_FLAG]).toBe(true);
  });

  it("follows a school's own pingService: false, as the v1 endpoint does", async () => {
    prisma.registration.findFirst.mockResolvedValue({
      country_code: 'ES',
      giga_id_school: '02C63702-B27B-4A7F-8013-309D34860CE9',
    });
    prisma.school.findFirst.mockResolvedValue({
      feature_flags: { pingService: false },
    });

    const flags = await controller.resolveForInstallation('school-install');

    expect(prisma.school.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { giga_id_school: '02c63702-b27b-4a7f-8013-309d34860ce9' },
      }),
    );
    expect(flags[PING_SERVICE_FLAG]).toBe(false);
  });

  it('keeps pingService on for a school whose feature_flags leave it out', async () => {
    prisma.school.findFirst.mockResolvedValue({ feature_flags: null });

    const flags = await controller.resolveForInstallation(
      undefined,
      'ES',
      '02c63702-b27b-4a7f-8013-309d34860ce9',
    );

    expect(flags[PING_SERVICE_FLAG]).toBe(true);
  });

  it('lets a pingService flag in the flag table win', async () => {
    featureFlagService.resolveAll.mockResolvedValue({
      [PING_SERVICE_FLAG]: false,
    });

    const flags = await controller.resolveForInstallation(
      undefined,
      'ES',
      '02c63702-b27b-4a7f-8013-309d34860ce9',
    );

    expect(flags[PING_SERVICE_FLAG]).toBe(false);
    expect(prisma.school.findFirst).not.toHaveBeenCalled();
  });
});
