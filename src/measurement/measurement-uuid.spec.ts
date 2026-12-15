import { resolveMeasurementUuid } from './measurement-uuid';

const leg = (UUID?: unknown) => ({
  LastClientMeasurement: { MeanClientMbps: 0.04 },
  LastServerMeasurement: { ConnectionInfo: { UUID } },
});

describe('resolveMeasurementUuid', () => {
  it('keeps the ID the app sends', () => {
    expect(
      resolveMeasurementUuid('ndt-sent', {
        'NDTResult.S2C': leg('ndt-download'),
        'NDTResult.C2S': leg('ndt-upload'),
      }),
    ).toBe('ndt-sent');
  });

  it.each([[''], ['  '], [null], [undefined]])(
    "uses the upload leg's ID when the app sends %p and the download leg has no server measurement",
    (uuid) => {
      expect(
        resolveMeasurementUuid(uuid, {
          'NDTResult.S2C': { LastClientMeasurement: { MeanClientMbps: 0.04 } },
          'NDTResult.C2S': leg('ndt-upload'),
        }),
      ).toBe('ndt-upload');
    },
  );

  it("prefers the download leg's ID over the upload leg's", () => {
    expect(
      resolveMeasurementUuid('', {
        'NDTResult.S2C': leg('ndt-download'),
        'NDTResult.C2S': leg('ndt-upload'),
      }),
    ).toBe('ndt-download');
  });

  it.each([
    ['no results', undefined],
    ['null results', null],
    ['no legs', {}],
    ['legs without a server measurement', { 'NDTResult.C2S': {} }],
    ['an empty leg ID', { 'NDTResult.C2S': leg('') }],
    ['a leg ID that is not a string', { 'NDTResult.C2S': leg(42) }],
  ])('returns null, not an empty string, with %s', (_, results) => {
    expect(resolveMeasurementUuid('', results)).toBeNull();
  });
});
