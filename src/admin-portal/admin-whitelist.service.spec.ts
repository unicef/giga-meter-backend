import { of, throwError } from 'rxjs';
import { AdminWhitelistService } from './admin-whitelist.service';

describe('AdminWhitelistService', () => {
  const production = [
    { code: 'KE', name: 'Kenya', whitelistedOn: '2024-01-05' },
  ];
  const report = { countries: jest.fn().mockResolvedValue(production) };
  const http = { get: jest.fn() };
  let service: AdminWhitelistService;
  const connected = {
    ADMIN_PORTAL_STAGING_URL: 'https://staging.example.org/',
    ADMIN_PORTAL_STAGING_TOKEN: 'staging-token',
  };
  const empty = () => of({ data: { countries: [], testSchools: [] } });
  const unavailable = (problem: string) => ({
    available: false,
    problem,
    countries: [],
    testSchools: [],
  });

  beforeEach(() => {
    http.get.mockReset();
    service = new AdminWhitelistService(http as any, report as any);
  });
  afterEach(() => jest.useRealTimers());

  it('shows production and says staging is not connected when unset', async () => {
    await expect(service.overview({})).resolves.toEqual({
      production: { countries: production },
      staging: unavailable('Staging is not connected to this portal yet.'),
    });
    expect(http.get).not.toHaveBeenCalled();
  });

  it.each([
    'http://staging.example.org',
    'ftp://staging.example.org',
    'not a url',
  ])('refuses a staging address without https (%s)', async (url) => {
    const { staging } = await service.overview({
      ...connected,
      ADMIN_PORTAL_STAGING_URL: url,
    });
    expect(staging).toEqual(
      unavailable('The staging address must start with https://.'),
    );
    expect(http.get).not.toHaveBeenCalled();
  });

  it('allows plain http for a local backend', async () => {
    http.get.mockReturnValue(empty());
    const { staging } = await service.overview({
      ...connected,
      ADMIN_PORTAL_STAGING_URL: 'http://localhost:3011',
    });
    expect(staging.available).toBe(true);
  });

  it("reads staging's report with the token, without following redirects, with limits", async () => {
    http.get.mockReturnValue(empty());
    await service.overview(connected);

    expect(http.get).toHaveBeenCalledWith(
      'https://staging.example.org/api/v1/whitelist-report',
      expect.objectContaining({
        headers: { 'x-whitelist-report-token': 'staging-token' },
        timeout: 15000,
        maxRedirects: 0,
        maxContentLength: 5_000_000,
        signal: expect.any(AbortSignal),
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

  it('caps how many rows it passes on', async () => {
    const school = (n: number) => ({
      countryCode: 'FJ',
      schoolId: `FijiTestSchool${n}`,
    });
    http.get.mockReturnValue(
      of({
        data: {
          countries: Array.from({ length: 1200 }, (_, n) => ({
            code: `C${n}`,
          })),
          testSchools: Array.from({ length: 6000 }, (_, n) => school(n)),
        },
      }),
    );
    const { staging } = await service.overview(connected);
    expect(staging.countries).toHaveLength(1000);
    expect(staging.testSchools).toHaveLength(5000);
  });

  it('reuses a good answer for a minute, then asks again', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });
    http.get.mockReturnValue(empty());
    await service.overview(connected);
    await service.overview(connected);
    expect(http.get).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-12-15T10:01:01Z'));
    await service.overview(connected);
    expect(http.get).toHaveBeenCalledTimes(2);

    // A different staging address or token is not served from the old answer.
    await service.overview({ ...connected, ADMIN_PORTAL_STAGING_TOKEN: 'new' });
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('does not keep a failed answer', async () => {
    http.get.mockReturnValueOnce(throwError(() => new Error('down')));
    http.get.mockReturnValueOnce(empty());
    expect((await service.overview(connected)).staging.available).toBe(false);
    expect((await service.overview(connected)).staging.available).toBe(true);
  });

  it.each([
    [
      'an error',
      throwError(() =>
        Object.assign(new Error('boom'), { response: { status: 401 } }),
      ),
    ],
    [
      'a redirect',
      throwError(() =>
        Object.assign(new Error('redirect'), { response: { status: 302 } }),
      ),
    ],
    ['an unexpected answer', of({ data: '<html>' })],
  ])(
    'still shows production when staging answers with %s',
    async (_, answer) => {
      http.get.mockReturnValue(answer);
      await expect(service.overview(connected)).resolves.toEqual({
        production: { countries: production },
        staging: unavailable('Could not reach staging. Try again in a minute.'),
      });
    },
  );
});
