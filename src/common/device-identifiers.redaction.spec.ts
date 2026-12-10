import {
  canSeeDeviceIdentifiers,
  CATEGORIES_WITHOUT_DEVICE_IDENTIFIERS,
  DEVICE_IDENTIFIER_EXCLUDE_RULES,
  redactDeviceIdentifiers,
} from './device-identifiers.redaction';

const measurement = () => ({
  id: '1',
  device_name: 'LAB-PC-07',
  device_model: 'OptiPlex 3080',
  device_hardware_id: '4C4C4544-0042-3510-8051-B4C04F4E4C32',
  windows_username: 'lab-user',
  installed_path: 'C:\\Users\\lab-user\\AppData\\Local\\Programs\\giga-meter',
  wifi_connections: [{ ssid: 'School-WiFi', bssid: 'aa:bb:cc:dd:ee:ff' }],
  mac_address: 'app-generated-id',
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
  it('hides them only from PUBLIC and PUBLIC_ALL', () => {
    expect(CATEGORIES_WITHOUT_DEVICE_IDENTIFIERS).toEqual([
      'PUBLIC',
      'PUBLIC_ALL',
    ]);
  });

  it.each([
    'GIGA_METER',
    'giga_meter',
    'ADMIN',
    'GOV',
    'GIGA_APPS',
    'GIGA_METER_APP',
    'NEW_PARTNER',
  ])('allows %s', (category) => {
    expect(canSeeDeviceIdentifiers(category)).toBe(true);
  });

  it.each(['PUBLIC', 'public', 'PUBLIC_ALL', 'public_all'])(
    'denies %s',
    (category) => {
      expect(canSeeDeviceIdentifiers(category)).toBe(false);
    },
  );

  it('denies a request with no category', () => {
    expect(canSeeDeviceIdentifiers(undefined)).toBe(false);
    expect(canSeeDeviceIdentifiers(null)).toBe(false);
    expect(canSeeDeviceIdentifiers('')).toBe(false);
  });
});

describe('redactDeviceIdentifiers', () => {
  it('removes the identifying fields and device_context keys', () => {
    expect(redactDeviceIdentifiers(measurement())).toEqual({
      id: '1',
      device_model: 'OptiPlex 3080',
      mac_address: 'app-generated-id',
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

  it('removes the fields from a registration, which has no device_context', () => {
    expect(
      redactDeviceIdentifiers({
        id: '7',
        giga_id_school: 'abc',
        mac_address: 'app-generated-id',
        device_hardware_id: 'HW-1',
        windows_username: 'lab-user',
        installed_path: 'C:\\giga',
        wifi_connections: [],
      }),
    ).toEqual({
      id: '7',
      giga_id_school: 'abc',
      mac_address: 'app-generated-id',
    });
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
      'device_hardware_id',
      'windows_username',
      'installed_path',
      'wifi_connections',
      'device_context.default_gateway',
      'device_context.dns_servers',
      'device_context.baseboard_serial',
      'device_context.disk_serial',
      'device_context.machine_guid',
    ]);
  });
});
