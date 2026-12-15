import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../common/public.decorator';
import { WhitelistReportController } from './whitelist-report.controller';

describe('WhitelistReportController', () => {
  const TOKEN = 'a'.repeat(40);
  const report = {
    countries: jest
      .fn()
      .mockResolvedValue([
        { code: 'FJ', name: 'Fiji', whitelistedOn: '2026-09-22' },
      ]),
    testSchools: jest.fn().mockResolvedValue([
      {
        countryCode: 'FJ',
        schoolId: 'FijiTestSchool1',
        name: 'Fiji test school 1',
        gigaId: null,
      },
    ]),
  };
  const controller = new WhitelistReportController(report as any);
  const saved = process.env.WHITELIST_REPORT_TOKEN;

  afterEach(() => {
    if (saved === undefined) delete process.env.WHITELIST_REPORT_TOKEN;
    else process.env.WHITELIST_REPORT_TOKEN = saved;
    jest.clearAllMocks();
  });

  it('skips the app API-key guards (it checks its own token)', () => {
    expect(new Reflector().get(IS_PUBLIC_KEY, WhitelistReportController)).toBe(
      true,
    );
  });

  it('is switched off (404) when no token is set', async () => {
    delete process.env.WHITELIST_REPORT_TOKEN;
    await expect(controller.get(TOKEN)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(report.countries).not.toHaveBeenCalled();
  });

  it('is switched off (404) when the token is too short to be safe', async () => {
    process.env.WHITELIST_REPORT_TOKEN = 'short';
    await expect(controller.get('short')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each([undefined, '', 'wrong', `${TOKEN}x`])(
    'refuses a missing or wrong token (%p)',
    async (given) => {
      process.env.WHITELIST_REPORT_TOKEN = TOKEN;
      await expect(controller.get(given)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(report.countries).not.toHaveBeenCalled();
      expect(report.testSchools).not.toHaveBeenCalled();
    },
  );

  it('returns the whitelist and test schools for the right token', async () => {
    process.env.WHITELIST_REPORT_TOKEN = ` ${TOKEN} `;
    await expect(controller.get(TOKEN)).resolves.toEqual({
      countries: [{ code: 'FJ', name: 'Fiji', whitelistedOn: '2026-09-22' }],
      testSchools: [
        {
          countryCode: 'FJ',
          schoolId: 'FijiTestSchool1',
          name: 'Fiji test school 1',
          gigaId: null,
        },
      ],
    });
  });
});
