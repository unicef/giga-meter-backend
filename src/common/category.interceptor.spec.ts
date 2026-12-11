import { Test, TestingModule } from '@nestjs/testing';
import { CategoryResponseInterceptor } from './category.interceptor';
import { CategoryConfigProvider } from './category-config.provider';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { of, firstValueFrom } from 'rxjs';
import { CategoryConfigType } from './category.config';

// Mocks
const mockCategoryConfigProvider = {
  getDefaultCategory: jest.fn(),
  getCategoryConfig: jest.fn(),
};

const mockExecutionContext = (request: any): ExecutionContext => ({
  switchToHttp: () => ({
    getRequest: () => request,
  }),
} as any);

const mockCallHandler = (response: any): CallHandler => ({
  handle: () => of(response),
});

describe('CategoryResponseInterceptor', () => {
  let interceptor: CategoryResponseInterceptor;
  let configProvider: typeof mockCategoryConfigProvider;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoryResponseInterceptor,
        { provide: CategoryConfigProvider, useValue: mockCategoryConfigProvider },
      ],
    }).compile();

    interceptor = module.get<CategoryResponseInterceptor>(CategoryResponseInterceptor);
    configProvider = module.get(CategoryConfigProvider);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });

  it('should return data as is if no filters are defined', async () => {
    const response = { data: { id: 1, name: 'test' } };
    const context = mockExecutionContext({ category: 'test', path: '/test' });
    const callHandler = mockCallHandler(response);
    configProvider.getCategoryConfig.mockResolvedValue({ responseFilters: {} });

    const result = await firstValueFrom(interceptor.intercept(context, callHandler));
    const finalResult = await result;
    expect(finalResult.data).toEqual({ id: 1, name: 'test' });
  });

  it('should return null or undefined responses as is', async () => {
    const context = mockExecutionContext({ category: 'test', path: '/test' });
    const callHandler = mockCallHandler(null);
    configProvider.getCategoryConfig.mockResolvedValue({ responseFilters: { include: ['id'] } });

    const result = await firstValueFrom(interceptor.intercept(context, callHandler));
    const finalResult = await result;
    expect(finalResult).toBeNull();
  });

  describe('Include Filters', () => {
    it('should include only specified top-level fields', async () => {
      const response = { data: { id: 1, name: 'test', secret: 'secret' } };
      const context = mockExecutionContext({ category: 'test', path: '/test' });
      const callHandler = mockCallHandler(response);
      const config: Partial<CategoryConfigType> = {
        responseFilters: { include: ['id', 'name'] },
        allowedCountries: [],
      };
      configProvider.getCategoryConfig.mockResolvedValue(config as any);

      const result = await firstValueFrom(interceptor.intercept(context, callHandler));
      const finalResult = await result;
      expect(finalResult.data).toEqual({ id: 1, name: 'test' });
      expect(finalResult.data.secret).toBeUndefined();
    });

    it('should handle nested includes', async () => {
        const response = { data: { id: 1, user: { id: 10, name: 'user', role: 'admin' } } };
        const context = mockExecutionContext({ category: 'test', path: '/test' });
        const callHandler = mockCallHandler(response);
        const config: Partial<CategoryConfigType> = {
          responseFilters: { include: ['id', 'user.id', 'user.name'] },
          allowedCountries: [],
        };
        configProvider.getCategoryConfig.mockResolvedValue(config as any);
  
        const result = await firstValueFrom(interceptor.intercept(context, callHandler));
        const finalResult = await result;
        expect(finalResult.data).toEqual({ id: 1, user: { id: 10, name: 'user' } });
      });

      it('should handle array includes', async () => {
        const response = { data: [{ id: 1, name: 'a', value: 100 }, { id: 2, name: 'b', value: 200 }] };
        const context = mockExecutionContext({ category: 'test', path: '/test' });
        const callHandler = mockCallHandler(response);
        const config: Partial<CategoryConfigType> = {
          responseFilters: { include: ['id'] },
          allowedCountries: [],
        };
        configProvider.getCategoryConfig.mockResolvedValue(config as any);
  
        const result = await firstValueFrom(interceptor.intercept(context, callHandler));
        const finalResult = await result;
        expect(finalResult.data).toEqual([{ id: 1 }, { id: 2 }]);
      });
  });

  describe('Exclude Filters', () => {
    it('should exclude specified top-level fields', async () => {
        const response = { data: { id: 1, name: 'test', secret: 'secret' } };
        const context = mockExecutionContext({ category: 'test', path: '/test' });
        const callHandler = mockCallHandler(response);
        const config: Partial<CategoryConfigType> = {
          responseFilters: { exclude: ['secret'] },
          allowedCountries: [],
        };
        configProvider.getCategoryConfig.mockResolvedValue(config as any);
  
        const result = await firstValueFrom(interceptor.intercept(context, callHandler));
        const finalResult = await result;
        expect(finalResult.data).toEqual({ id: 1, name: 'test' });
      });

      it('should handle nested excludes', async () => {
        const response = { data: { id: 1, user: { id: 10, name: 'user', role: 'admin' } } };
        const context = mockExecutionContext({ category: 'test', path: '/test' });
        const callHandler = mockCallHandler(response);
        const config: Partial<CategoryConfigType> = {
          responseFilters: { exclude: ['user.role'] },
          allowedCountries: [],
        };
        configProvider.getCategoryConfig.mockResolvedValue(config as any);
  
        const result = await firstValueFrom(interceptor.intercept(context, callHandler));
        const finalResult = await result;
        expect(finalResult.data).toEqual({ id: 1, user: { id: 10, name: 'user' } });
      });
  });

  it('should merge global and endpoint-specific filters', async () => {
    const response = { data: { id: 1, name: 'test', secret: 'secret', extra: 'field' } };
    const context = mockExecutionContext({ category: 'test', route: { path: '/specific' } });
    const callHandler = mockCallHandler(response);
    const config: Partial<CategoryConfigType> = {
      responseFilters: {
        exclude: ['secret'], // Global exclude
        endpoints: {
          '/specific': {
            exclude: ['extra'], // Endpoint-specific exclude
          },
        },
      },
      allowedCountries: [],
    };
    configProvider.getCategoryConfig.mockResolvedValue(config as any);

    const result = await firstValueFrom(interceptor.intercept(context, callHandler));
    const finalResult = await result;
    expect(finalResult.data).toEqual({ id: 1, name: 'test' });
  });

  describe('device identifiers', () => {
    // Only PUBLIC gets them removed; every other category keeps them.
    const KEEP = ['GIGA_METER', 'ADMIN', 'GOV', 'GIGA_APPS', 'GIGA_METER_APP'];
    const measurement = () => ({
      id: '1',
      Download: 12.5,
      device_name: 'LAB-PC-07',
      device_context: {
        connection_type: 'wifi',
        default_gateway: '192.168.1.1',
        dns_servers: ['192.168.1.1'],
        baseboard_serial: 'BSN123',
        disk_serial: 'DSN456',
        machine_guid: '0f8fad5b-d9cb-469f-a165-70867728950e',
      },
    });
    const redacted = {
      id: '1',
      Download: 12.5,
      device_context: { connection_type: 'wifi' },
    };

    const run = async (request: any, response: any) => {
      const result = await firstValueFrom(
        interceptor.intercept(mockExecutionContext(request), mockCallHandler(response)),
      );
      return await result;
    };

    it('removes them from a PUBLIC list even with no response filters', async () => {
      configProvider.getCategoryConfig.mockResolvedValue({ responseFilters: {} });

      const result = await run(
        { category: 'PUBLIC', path: '/api/v1/measurements' },
        { success: true, data: [measurement(), measurement()] },
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual([redacted, redacted]);
    });

    it('removes them after the configured filters run', async () => {
      configProvider.getCategoryConfig.mockResolvedValue({
        responseFilters: { exclude: ['ip_address', 'school_id'] },
      });

      const result = await run(
        { category: 'PUBLIC', path: '/api/v1/measurements' },
        { data: [{ ...measurement(), ip_address: '1.2.3.4', school_id: 'x' }] },
      );

      expect(result.data).toEqual([redacted]);
    });

    it('removes them even when an include filter asks for them', async () => {
      configProvider.getCategoryConfig.mockResolvedValue({
        responseFilters: { include: ['id', 'device_name', 'device_context'] },
      });

      const result = await run(
        { category: 'PUBLIC', path: '/api/v1/measurements' },
        { data: measurement() },
      );

      expect(result.data).toEqual({
        id: '1',
        device_context: { connection_type: 'wifi' },
      });
    });

    it('removes them when the request has no category (default category)', async () => {
      configProvider.getDefaultCategory.mockResolvedValue('PUBLIC');
      configProvider.getCategoryConfig.mockResolvedValue({ responseFilters: {} });

      const result = await run({ path: '/api/v1/measurements' }, { data: [measurement()] });

      expect(result.data).toEqual([redacted]);
    });

    it.each(KEEP)('keeps them for %s', async (category) => {
      configProvider.getCategoryConfig.mockResolvedValue({ responseFilters: {} });

      const result = await run(
        { category, path: '/api/v1/measurements' },
        { data: [measurement()] },
      );

      expect(result.data).toEqual([measurement()]);
    });

    it.each([
      { exclude: ['ip_address', 'device_context.cpu_load_percent'] },
      { include: ['id', 'device_context.connection_type'] },
    ])(
      'does not change a cached response when %j filters run',
      async (responseFilters) => {
        configProvider.getCategoryConfig.mockResolvedValue({ responseFilters });
        const item = () => ({
          id: '1',
          ip_address: '1.2.3.4',
          device_context: { connection_type: 'wifi', cpu_load_percent: 12 },
        });
        const cached = { data: [item()] };

        const result = await run(
          { category: 'GIGA_METER', path: '/api/v1/measurements' },
          cached,
        );

        expect(cached).toEqual({ data: [item()] });
        expect(result).not.toBe(cached);
        expect(result.data[0].device_context).toEqual({ connection_type: 'wifi' });
      },
    );

    it('does not change a response object that may be cached', async () => {
      configProvider.getCategoryConfig.mockResolvedValue({ responseFilters: {} });
      const cached = { data: [measurement()] };

      await run({ category: 'PUBLIC', path: '/api/v1/measurements' }, cached);

      expect(cached).toEqual({ data: [measurement()] });
    });

    it.each([
      [
        'Prometheus text',
        '# HELP up 1 if the target is up\n# TYPE up gauge\nup 1\n',
      ],
      ['an array', [{ id: '1', ip_address: '1.2.3.4' }]],
      ['a Buffer', Buffer.from('up 1\n')],
    ])(
      'returns %s untouched when filters are configured',
      async (_label, body) => {
        configProvider.getCategoryConfig.mockResolvedValue({
          responseFilters: { exclude: ['ip_address'] },
        });

        const result = await run(
          { category: 'PUBLIC', path: '/metrics' },
          body,
        );

        expect(result).toBe(body);
      },
    );

    describe('in a school registration', () => {
      const school = () => ({
        id: '7',
        giga_id_school: 'abc',
        mac_address: 'app-generated-id',
        device_hardware_id: '4C4C4544-0042-3510-8051-B4C04F4E4C32',
        windows_username: 'lab-user',
        installed_path: 'C:\\giga-meter',
        wifi_connections: [{ ssid: 'School-WiFi', bssid: 'aa:bb:cc:dd:ee:ff' }],
      });

      it.each(['PUBLIC', 'PUBLIC_ALL'])('removes them for %s and keeps mac_address', async (category) => {
        configProvider.getCategoryConfig.mockResolvedValue({ responseFilters: {} });

        const result = await run(
          { category, path: '/api/v1/dailycheckapp_schools' },
          { data: [school()] },
        );

        expect(result.data).toEqual([
          { id: '7', giga_id_school: 'abc', mac_address: 'app-generated-id' },
        ]);
      });

      it.each(KEEP)('keeps them for %s', async (category) => {
        configProvider.getCategoryConfig.mockResolvedValue({ responseFilters: {} });

        const result = await run(
          { category, path: '/api/v1/dailycheckapp_schools' },
          { data: [school()] },
        );

        expect(result.data).toEqual([school()]);
      });
    });
  });
});
