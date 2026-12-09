import {
  canSeeDeviceIdentifiers,
  DEVICE_IDENTIFIER_EXCLUDE_RULES,
  redactDeviceIdentifiers,
} from './device-identifiers.redaction';

const measurement = () => ({
  id: '1',
  device_name: 'LAB-PC-07',
  device_model: 'OptiPlex 3080',
  device_context: {
    connection_type: 'ethernet',
    default_gateway: '192.168.1.1',
    dns_servers: ['192.168.1.1', '8.8.8.8'],
    cpu_load_percent: 12,
    baseboard_serial: 'BSN123',
    disk_serial: 'DSN456',
    machine_guid: '0f8fad5b-d9cb-469f-a165-70867728950e',
  },
});

describe('canSeeDeviceIdentifiers', () => {
  it.each(['GIGA_METER', 'giga_meter', 'ADMIN', 'admin'])(
    'allows the internal category %s',
    (category) => {
      expect(canSeeDeviceIdentifiers(category)).toBe(true);
    },
  );

  it.each([
    'PUBLIC',
    'public',
    'GOV',
    'GIGA_APPS',
    'GIGA_METER_APP',
    'NEW_PARTNER',
  ])('denies %s', (category) => {
    expect(canSeeDeviceIdentifiers(category)).toBe(false);
  });

  it('denies a request with no category', () => {
    expect(canSeeDeviceIdentifiers(undefined)).toBe(false);
    expect(canSeeDeviceIdentifiers(null)).toBe(false);
    expect(canSeeDeviceIdentifiers('')).toBe(false);
  });
});

describe('redactDeviceIdentifiers', () => {
  it('removes device_name and the identifying device_context keys', () => {
    expect(redactDeviceIdentifiers(measurement())).toEqual({
      id: '1',
      device_model: 'OptiPlex 3080',
      device_context: { connection_type: 'ethernet', cpu_load_percent: 12 },
    });
  });

  it('does not change the object it was given', () => {
    const original = measurement();
    const snapshot = JSON.parse(JSON.stringify(original));

    redactDeviceIdentifiers(original);

    expect(original).toEqual(snapshot);
  });

  it('sets device_context to null when only identifying keys were in it', () => {
    const result = redactDeviceIdentifiers({
      id: '1',
      device_context: { machine_guid: 'abc', disk_serial: 'def' },
    });
    expect(result).toEqual({ id: '1', device_context: null });
  });

  it('returns the same object when there is nothing to remove', () => {
    const item = { id: '1', device_context: { connection_type: 'wifi' } };
    expect(redactDeviceIdentifiers(item)).toBe(item);
  });

  it('leaves non-objects alone', () => {
    expect(redactDeviceIdentifiers(null)).toBeNull();
    expect(redactDeviceIdentifiers('text')).toBe('text');
    const list = [1, 2];
    expect(redactDeviceIdentifiers(list)).toBe(list);
  });

  it('keeps a null device_context as is', () => {
    expect(
      redactDeviceIdentifiers({
        id: '1',
        device_name: 'PC',
        device_context: null,
      }),
    ).toEqual({ id: '1', device_context: null });
  });
});

describe('DEVICE_IDENTIFIER_EXCLUDE_RULES', () => {
  it('lists every field as a response-filter path', () => {
    expect(DEVICE_IDENTIFIER_EXCLUDE_RULES).toEqual([
      'device_name',
      'device_context.default_gateway',
      'device_context.dns_servers',
      'device_context.baseboard_serial',
      'device_context.disk_serial',
      'device_context.machine_guid',
    ]);
  });
});
