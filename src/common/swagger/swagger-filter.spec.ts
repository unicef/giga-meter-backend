import { filterSwaggerDocByCategory } from './swagger-filter';
import { OpenAPIObject } from '@nestjs/swagger';
import { CategoryConfigType } from '../category.config';

describe('filterSwaggerDocByCategory', () => {
  let mockDocument: OpenAPIObject;

  beforeEach(() => {
    mockDocument = {
      openapi: '3.0.0',
      info: { title: 'Test API', version: '1.0', description: 'Original Description' },
      paths: {
        '/users': {
          get: { responses: { '200': { description: 'User Response', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } } } },
          post: { responses: { '201': { description: 'User Response', content: { 'application/json': { schema: { $ref: '#/components/schemas/User' } } } } } },
        },
        '/posts/{postId}': {
          get: { responses: { '200': { description: 'Post Response', content: { 'application/json': { schema: { $ref: '#/components/schemas/Post' } } } } } },
        },
        '/admin': {
          get: { responses: { '200': { description: 'Admin data' } } },
        },
      },
      components: {
        schemas: {
          User: { type: 'object', properties: { id: { type: 'number' }, name: { type: 'string' }, password: { type: 'string' } } },
          Post: { type: 'object', properties: { postId: { type: 'number' }, content: { type: 'string' } } },
        },
      },
    };
  });

  it('should return the original document if category config is null', () => {
    const filtered = filterSwaggerDocByCategory(mockDocument, null);
    expect(filtered).toEqual(mockDocument);
  });

  it('should return empty paths if swagger.visible is false', () => {
    const config: CategoryConfigType = {
      name: 'hidden',
      swagger: { visible: false },
      allowedCountries: [],
    } as any;
    const filtered = filterSwaggerDocByCategory(mockDocument, config);
    expect(filtered.paths).toEqual({});
  });

  it('should update swagger info based on category config', () => {
    const config: CategoryConfigType = {
      name: 'custom-info',
      swagger: { visible: true, title: 'Custom Title', description: 'Custom Description' },
      allowedCountries: [],
    } as any;
    const filtered = filterSwaggerDocByCategory(mockDocument, config);
    expect(filtered.info.title).toBe('Custom Title');
    expect(filtered.info.description).toBe('Custom Description');
  });

  it('should filter paths based on allowedAPIs', () => {
    const config: CategoryConfigType = {
      name: 'user-only',
      swagger: { visible: true },
      allowedAPIs: [{ url: '/users', methods: ['GET'] }],
      allowedCountries: [],
    } as any;
    const filtered = filterSwaggerDocByCategory(mockDocument, config);
    expect(filtered.paths).toHaveProperty('/users');
    expect(filtered.paths['/users']).toHaveProperty('get');
    expect(filtered.paths['/users']).not.toHaveProperty('post');
    expect(filtered.paths).not.toHaveProperty('/posts/{postId}');
    expect(filtered.paths).not.toHaveProperty('/admin');
  });

  it('should filter paths based on notAllowedAPIs', () => {
    const config: CategoryConfigType = {
      name: 'no-admin',
      swagger: { visible: true },
      notAllowedAPIs: [{ url: '/admin', methods: ['*'] }],
      allowedCountries: [],
    } as any;
    const filtered = filterSwaggerDocByCategory(mockDocument, config);
    expect(filtered.paths).toHaveProperty('/users');
    expect(filtered.paths).toHaveProperty('/posts/{postId}');
    expect(filtered.paths).not.toHaveProperty('/admin');
  });

  it('should filter schemas based on allowed paths', () => {
    const config: CategoryConfigType = {
      name: 'post-viewer',
      swagger: { visible: true },
      allowedAPIs: [{ url: '/posts/{postId}', methods: ['GET'] }],
      allowedCountries: [],
    } as any;
    const filtered = filterSwaggerDocByCategory(mockDocument, config);
    expect(filtered.components.schemas).toHaveProperty('Post');
    expect(filtered.components.schemas).not.toHaveProperty('User');
  });

  it('should filter schema properties based on responseFilters', () => {
    const config: CategoryConfigType = {
      name: 'user-viewer',
      swagger: { visible: true },
      allowedAPIs: [{ url: '/users', methods: ['GET'] }],
      responseFilters: { exclude: ['password'] },
      allowedCountries: [],
    } as any;
    const filtered = filterSwaggerDocByCategory(mockDocument, config);
    const userSchema = filtered.components.schemas.User as any;
    expect(userSchema.properties).toHaveProperty('id');
    expect(userSchema.properties).toHaveProperty('name');
    expect(userSchema.properties).not.toHaveProperty('password');
  });

  describe('device identifiers', () => {
    beforeEach(() => {
      mockDocument.paths['/measurements'] = {
        get: { responses: { '200': { description: 'Measurements', content: { 'application/json': { schema: { $ref: '#/components/schemas/Measurement' } } } } } },
      };
      mockDocument.components.schemas.Measurement = {
        type: 'object',
        properties: {
          id: { type: 'string' },
          device_name: { type: 'string' },
          device_model: { type: 'string' },
          device_context: { type: 'object' },
          device_hardware_id: { type: 'string' },
          windows_username: { type: 'string' },
          installed_path: { type: 'string' },
          wifi_connections: { type: 'array' },
          mac_address: { type: 'string' },
        },
      };
    });

    const configFor = (name: string): CategoryConfigType => ({
      name,
      swagger: { visible: true },
      allowedAPIs: [{ url: '/measurements', methods: ['GET'] }],
      responseFilters: { exclude: [] },
      allowedCountries: [],
    }) as any;

    const hidden = [
      'device_name',
      'device_hardware_id',
      'windows_username',
      'installed_path',
      'wifi_connections',
    ];

    it.each(['PUBLIC', 'PUBLIC_ALL'])('leaves the identifying fields out of the %s docs', (category) => {
      const filtered = filterSwaggerDocByCategory(mockDocument, configFor(category));
      const props = (filtered.components.schemas.Measurement as any).properties;
      hidden.forEach((field) => expect(props).not.toHaveProperty(field));
      expect(props).toHaveProperty('device_model');
      expect(props).toHaveProperty('device_context');
      expect(props).toHaveProperty('mac_address');
    });

    it('leaves them out even when a PUBLIC include list names them', () => {
      const config = {
        ...configFor('PUBLIC'),
        responseFilters: { include: ['id', 'device_name', 'device_hardware_id'] },
      } as any;
      const filtered = filterSwaggerDocByCategory(mockDocument, config);
      const props = (filtered.components.schemas.Measurement as any).properties;
      expect(props).toHaveProperty('id');
      expect(props).not.toHaveProperty('device_name');
      expect(props).not.toHaveProperty('device_hardware_id');
    });

    it.each(['GIGA_METER', 'GOV'])('keeps them in the %s docs', (category) => {
      const filtered = filterSwaggerDocByCategory(mockDocument, configFor(category));
      const props = (filtered.components.schemas.Measurement as any).properties;
      hidden.forEach((field) => expect(props).toHaveProperty(field));
    });
  });
});
