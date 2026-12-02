import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  GetEntityPingRecordsQueryDto,
  GetRawPingsQueryDto,
  GetRawPingsResponseDto,
} from './ping-aggregation.dto';

describe('PingAggregationDto', () => {
  it('should be defined', () => {
    expect(new GetRawPingsQueryDto()).toBeDefined();
    expect(new GetRawPingsResponseDto()).toBeDefined();
  });

  describe('GetEntityPingRecordsQueryDto', () => {
    const errorsFor = async (query: Record<string, string>) => {
      const dto = plainToInstance(GetEntityPingRecordsQueryDto, {
        from: '2026-11-01',
        to: '2026-11-30',
        ...query,
      });
      return (await validate(dto)).map((error) => error.property);
    };

    it('accepts a three-letter country code in any case', async () => {
      expect(await errorsFor({ country_iso3_code: 'KEN' })).toEqual([]);
      expect(await errorsFor({ country_iso3_code: 'ken' })).toEqual([]);
    });

    it('rejects a country code with LIKE wildcards or the wrong length', async () => {
      for (const country_iso3_code of ['K%N', 'K_N', '%', 'KENYA']) {
        expect(await errorsFor({ country_iso3_code })).toEqual([
          'country_iso3_code',
        ]);
      }
    });

    it('rejects a page size over 1000', async () => {
      expect(await errorsFor({ pageSize: '1001' })).toEqual(['pageSize']);
    });
  });
});
