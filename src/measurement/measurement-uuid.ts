const DOWNLOAD_LEG = 'NDTResult.S2C';
const UPLOAD_LEG = 'NDTResult.C2S';

/** The M-Lab ID of one leg of an ndt7 test, if its server reported one. */
function legUuid(results: unknown, leg: string): string | null {
  const uuid = (results as Record<string, any> | null | undefined)?.[leg]
    ?.LastServerMeasurement?.ConnectionInfo?.UUID;
  return typeof uuid === 'string' && uuid.trim() ? uuid : null;
}

/**
 * The test ID to store for a measurement.
 *
 * The app takes it from the download leg's server measurement, and since 2.0.4
 * it also saves tests without one, with an empty ID. Those usually still have
 * the upload leg's ID in their results, so use that. M-Lab gives each leg its
 * own ID, so a fallback ID matches M-Lab's upload data, not its download data.
 * Null, never an empty string, when there is no ID at all.
 */
export function resolveMeasurementUuid(
  uuid: string | null | undefined,
  results: unknown,
): string | null {
  return (
    (uuid?.trim() ? uuid : null) ??
    legUuid(results, DOWNLOAD_LEG) ??
    legUuid(results, UPLOAD_LEG)
  );
}
