import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/node';
import * as request from 'supertest';
import { AllExceptionFilter } from '../common/common.filter';
import { WhitelistReportController } from './whitelist-report.controller';
import { WhitelistReportService } from './whitelist-report.service';

jest.mock('@sentry/node', () => ({ captureException: jest.fn() }));

// Through a real app, so the header name and the 404 body are checked too.
describe('GET /api/v1/whitelist-report over HTTP', () => {
  const TOKEN = 'b'.repeat(40);
  const saved = process.env.WHITELIST_REPORT_TOKEN;
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [WhitelistReportController],
      providers: [
        {
          provide: WhitelistReportService,
          useValue: {
            countries: async () => [
              { code: 'FJ', name: 'Fiji', whitelistedOn: null },
            ],
            testSchools: async () => [],
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalFilters(new AllExceptionFilter());
    await app.init();
  });

  afterAll(() => app.close());

  afterEach(() => {
    if (saved === undefined) delete process.env.WHITELIST_REPORT_TOKEN;
    else process.env.WHITELIST_REPORT_TOKEN = saved;
    jest.clearAllMocks();
  });

  it('looks like a missing page, and stays out of Sentry, while switched off', async () => {
    delete process.env.WHITELIST_REPORT_TOKEN;
    await request(app.getHttpServer())
      .get('/api/v1/whitelist-report')
      .set('x-whitelist-report-token', TOKEN)
      .expect(404, {
        statusCode: 404,
        message: 'Cannot GET /api/v1/whitelist-report',
      });
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('answers with the token in the x-whitelist-report-token header', async () => {
    process.env.WHITELIST_REPORT_TOKEN = TOKEN;
    await request(app.getHttpServer())
      .get('/api/v1/whitelist-report')
      .set('x-whitelist-report-token', TOKEN)
      .expect(200, {
        countries: [{ code: 'FJ', name: 'Fiji', whitelistedOn: null }],
        testSchools: [],
      });
  });

  it('refuses the token in any other header', async () => {
    process.env.WHITELIST_REPORT_TOKEN = TOKEN;
    await request(app.getHttpServer())
      .get('/api/v1/whitelist-report')
      .set('Authorization', `Bearer ${TOKEN}`)
      .expect(401);
  });
});
