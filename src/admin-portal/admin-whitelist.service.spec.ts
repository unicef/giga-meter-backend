import { of, throwError } from 'rxjs';
import { AdminWhitelistService } from './admin-whitelist.service';

describe('AdminWhitelistService', () => {
  const production = [
    { code: 'KE', name: 'Kenya', whitelistedOn: '2024-01-05' },
  ];
  const report = { countries: jest.fn().mockResolvedValue(production) };
  const http = { get: jest.fn() };
  const service = new AdminWhitelistService(http as any, report as any);
  const connected = {
    ADMIN_PORTAL_STAGING_URL: 'https://staging.example.org/',
    ADMIN_PORTAL_STAGING_TOKEN: 'staging-token',
  };

  beforeEach(() => http.get.mockReset());

  it('shows production and says staging is not connected when unset', async () => {
    await expect(service.overview({})).resolves.toEqual({
      production: { countries: production },
      staging: {
        available: false,
        problem: 'Staging is not connected to this portal yet.',
        countries: [],
        testSchools: [],
      },
    });
    expect(http.get).not.toHaveBeenCalled();
  });

  it("reads staging's report with the token, server-side", async () => {
    http.get.mockReturnValue(of({ data: { countries: [], testSchools: [] } }));
    await service.overview(connected);

    expect(http.get).toHaveBeenCalledWith(
      'https://staging.example.org/api/v1/whitelist-report',
      expect.objectContaining({
        headers: { 'x-whitelist-report-token': 'staging-token' },
        timeout: 15000,
      }),
    );
  });

  it('passes on only the fields the page shows', async () => {
    http.get.mockReturnValue(
      of({
        data: {
          countries: [
            {
              code: 'fj',
              name: 'Fiji',
              whitelistedOn: '2026-09-22',
              secret: 'x',
            },
            { name: 'No code' },
          ],
          testSchools: [
            {
              countryCode: 'fj',
              schoolId: 'FijiTestSchool1',
              name: 'Fiji test school 1',
              gigaId: 'g',
              extra: 1,
            },
            { countryCode: 'FJ', schoolId: '' },
          ],
        },
      }),
    );

    const { staging } = await service.overview(connected);
    expect(staging).toEqual({
      available: true,
      countries: [{ code: 'FJ', name: 'Fiji', whitelistedOn: '2026-09-22' }],
      testSchools: [
        {
          countryCode: 'FJ',
          schoolId: 'FijiTestSchool1',
          name: 'Fiji test school 1',
          gigaId: 'g',
        },
      ],
    });
  });

  it.each([
    [
      'an error',
      throwError(() =>
        Object.assign(new Error('boom'), { response: { status: 401 } }),
      ),
    ],
    ['an unexpected answer', of({ data: '<html>' })],
  ])(
    'still shows production when staging answers with %s',
    async (_, answer) => {
      http.get.mockReturnValue(answer);
      await expect(service.overview(connected)).resolves.toEqual({
        production: { countries: production },
        staging: {
          available: false,
          problem: 'Could not reach staging. Try again in a minute.',
          countries: [],
          testSchools: [],
        },
      });
    },
  );
});
