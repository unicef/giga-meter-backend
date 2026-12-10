import { Category } from './category.config';

/**
 * Device-identifying fields that measurements and registrations carry, and who
 * may read them back.
 *
 * The Windows app uploads these to tell physical machines apart and to explain
 * network results. Each one identifies a single machine or the person using it
 * (computer name, firmware UUID, motherboard and disk serials, Windows
 * MachineGuid, Windows user name, install folder) or describes the school's
 * local network (router address, DNS servers, nearby Wi-Fi networks). None of
 * them is needed to read a measurement or a registration, so they are only
 * returned to internal callers. mac_address is not on the list: the app
 * generates it, and it changes with every install.
 *
 * The app's own key (GIGA_METER_APP) gets them removed too. The app sends
 * them but never reads them back.
 *
 * This list lives in code on purpose. Response filters can also come from the
 * category_config table, and a row there replaces the defaults in
 * category.config.ts, so a filter written only there could be lost by editing a
 * row. These fields are removed whatever the table says.
 */

/** Top-level response fields that identify a device. */
export const DEVICE_IDENTIFYING_FIELDS = [
  'device_name',
  // Firmware (SMBIOS) UUID, or the PC serial number when there is none.
  'device_hardware_id',
  'windows_username',
  'installed_path',
  // Includes each network's BSSID, which can locate the device.
  'wifi_connections',
] as const;

/** Keys inside `device_context` that identify a device or its local network. */
export const DEVICE_CONTEXT_IDENTIFYING_KEYS = [
  'default_gateway',
  'dns_servers',
  'baseboard_serial',
  'disk_serial',
  'machine_guid',
] as const;

/** The same fields as response-filter paths, for the per-category Swagger docs. */
export const DEVICE_IDENTIFIER_EXCLUDE_RULES: string[] = [
  ...DEVICE_IDENTIFYING_FIELDS,
  ...DEVICE_CONTEXT_IDENTIFYING_KEYS.map((key) => `device_context.${key}`),
];

/**
 * Categories that keep the fields. Every other category, including any added
 * later and the default one used when a request has no category, gets them
 * removed.
 */
const CATEGORIES_ALLOWED_DEVICE_IDENTIFIERS: string[] = [
  Category.GIGA_METER,
  Category.ADMIN,
];

export function canSeeDeviceIdentifiers(category?: string | null): boolean {
  if (!category) return false;
  return CATEGORIES_ALLOWED_DEVICE_IDENTIFIERS.includes(category.toUpperCase());
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Returns a copy of `item` without the device-identifying fields. The input is
 * never changed: list responses can be cached and shared between callers of
 * different categories.
 */
export function redactDeviceIdentifiers<T>(item: T): T {
  if (!isPlainObject(item)) return item;

  const hasTopLevel = DEVICE_IDENTIFYING_FIELDS.some((field) => field in item);
  const context = item.device_context;
  const hasContextKey =
    isPlainObject(context) &&
    DEVICE_CONTEXT_IDENTIFYING_KEYS.some((key) => key in context);

  if (!hasTopLevel && !hasContextKey) return item;

  const result: Record<string, unknown> = { ...item };
  for (const field of DEVICE_IDENTIFYING_FIELDS) {
    delete result[field];
  }
  if (hasContextKey) {
    const cleaned: Record<string, unknown> = { ...(context as object) };
    for (const key of DEVICE_CONTEXT_IDENTIFYING_KEYS) {
      delete cleaned[key];
    }
    result.device_context = Object.keys(cleaned).length > 0 ? cleaned : null;
  }
  return result as T;
}
