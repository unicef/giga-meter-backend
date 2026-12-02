import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  Matches,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class GetRawPingsQueryDto {
  @ApiProperty({
    description:
      'The GIGA ID of a school, eg: hfi3h5e5-2cc0-365c-8424-db9d0b6d02af',
    required: false,
  })
  @IsString()
  giga_id_school: string;

  @ApiProperty({
    description: 'Start date of the range',
    required: true,
    example: new Date(new Date().setHours(0, 0, 0, 0) - 1)
      .toISOString()
      .substring(0, 10),
  })
  @IsDateString()
  from: string;

  @ApiProperty({
    description: 'End date of the range',
    required: true,
    //EXAMPLE OF CURRENT DATE.
    example: new Date(new Date().setHours(23, 59, 59, 999))
      .toISOString()
      .substring(0, 10),
  })
  @IsDateString()
  to: string;

  @ApiProperty({ description: 'Page number', required: false, default: 1 })
  @Type(() => Number)
  @IsInt()
  page?: number = 1;

  @ApiProperty({
    required: false,
    description: 'Number of items per page',
    default: 100,
    minimum: 1,
  })
  @IsInt()
  @Type(() => Number)
  pageSize?: number = 100;
}

export class SyncQueryDto {
  @ApiPropertyOptional({
    description:
      'The specific date to run aggregation for. If not provided, it runs for the previous day.',
    type: String,
    format: 'date',
    example: new Date(new Date().setHours(0, 0, 0, 0) - 1)
      .toISOString()
      .substring(0, 10),
  })
  syncDate?: string;
}

/** One row of connectivity_ping_checks_daily_aggr, as GET /records returns it. */
class PingCheckDto {
  @ApiProperty()
  id: number;
  @ApiProperty({ description: 'Day the pings were aggregated for (UTC)' })
  timestamp_date: Date;
  @ApiProperty()
  giga_id_school: string;
  @ApiProperty({
    nullable: true,
    description:
      'Device the pings came from. For installs that report a browser id ' +
      '(app releases before the facility registration) it is that id. For ' +
      'installs registered through /api/v2 it is "registration:<registration_id>".',
    example: 'registration:42',
  })
  browser_id: string | null;
  @ApiProperty({ description: 'Pings that were connected' })
  is_connected_true: number;
  @ApiProperty({ description: 'All pings of the day' })
  is_connected_all: number;
  @ApiProperty({ description: 'is_connected_true / is_connected_all, in %' })
  uptime: number;
  @ApiProperty({ nullable: true, description: 'Average latency in ms' })
  unloaded_latency_avg: number | null;
  @ApiProperty()
  created_at: Date;
}

class MetaDto {
  @ApiProperty()
  page: number;
  @ApiProperty()
  pageSize: number;
  @ApiProperty()
  total: number;
  @ApiPropertyOptional()
  aggregationSchedulerStatus?: string;
  @ApiPropertyOptional()
  aggregationSchedulerLastRunTime?: string;
}

export class GetRawPingsResponseDto {
  @ApiProperty({ type: MetaDto })
  meta: MetaDto;
  @ApiProperty({ type: [PingCheckDto] })
  data: PingCheckDto[];
}

export class GetRawPingConnectivityDto {
  @ApiProperty({
    description:
      'The GIGA ID of a school, eg: hfi3h5e5-2cc0-365c-8424-db9d0b6d02af',
    required: false,
  })
  @IsString()
  giga_id_school: string;

  @ApiProperty({
    description: 'Start date of the range',
    required: true,
    example: new Date(new Date().setHours(0, 0, 0, 0) - 1)
      .toISOString()
      .substring(0, 10),
  })
  @IsDateString()
  from: string;

  @ApiProperty({
    description: 'End date of the range',
    required: true,
    //EXAMPLE OF CURRENT DATE.
    example: new Date(new Date().setHours(23, 59, 59, 999))
      .toISOString()
      .substring(0, 10),
  })
  @IsDateString()
  to: string;

  @ApiProperty({
    description: 'record size number',
    required: true,
    default: 100,
    minimum: 100,
    maximum: 10000,
  })
  @IsInt()
  @Type(() => Number)
  size: number = 100;

  @ApiProperty({
    description: 'record size number',
    required: true,
    default: 1,
    minimum: 1,
    maximum: 10000,
  })
  @IsInt()
  @Type(() => Number)
  page: number = 1;
}

export class GetRawPingConnectivityResponseDto {
  @ApiProperty({ type: MetaDto })
  meta: MetaDto;
  @ApiProperty({ type: [PingCheckDto] })
  data: PingCheckDto[];
}

export class PingRecordDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  timestamp: string;

  @ApiProperty({
    example: false,
  })
  isConnected: boolean;

  @ApiProperty()
  errorMessage: string | null;

  @ApiProperty()
  giga_id_school: string;

  @ApiProperty()
  app_local_uuid: string;

  @ApiProperty({ example: 'device-020' })
  deviceId?: string;

  @ApiProperty({ example: 'device-020' })
  browserId?: string;

  @ApiProperty()
  latency: number | null;

  @ApiProperty()
  created_at: string;
}

export class PingRecordResponseDto {
  @ApiProperty({ type: [PingRecordDto] })
  data: PingRecordDto[];
}

export class GetEntityPingRecordsQueryDto {
  @ApiPropertyOptional({
    description:
      'Facility type: health, or school (read from the school summary that GET /records uses). Default: health',
    example: 'health',
    default: 'health',
  })
  @IsOptional()
  @IsString()
  entity_type?: string = 'health';

  @ApiPropertyOptional({
    description: "The facility's Giga ID (for health, its health_id_giga)",
  })
  @IsOptional()
  @IsString()
  giga_id?: string;

  @ApiPropertyOptional({
    description: 'ISO3 code of the facility country, eg: KEN',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\s*[A-Za-z]{3}\s*$/, {
    message: 'country_iso3_code must be a three-letter ISO3 code',
  })
  country_iso3_code?: string;

  @ApiProperty({
    description: 'First day of the range (UTC)',
    example: new Date(new Date().setHours(0, 0, 0, 0) - 1)
      .toISOString()
      .substring(0, 10),
  })
  @IsDateString()
  from: string;

  @ApiProperty({
    description: 'Last day of the range (UTC)',
    example: new Date().toISOString().substring(0, 10),
  })
  @IsDateString()
  to: string;

  @ApiPropertyOptional({ description: 'Page number, from 1', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Rows per page (1-1000)',
    default: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  pageSize?: number = 100;
}

/** One row of connectivity_ping_checks_daily_aggr_entity. */
class EntityPingCheckDto {
  @ApiProperty()
  id: number;
  @ApiProperty({ description: 'Day the pings were aggregated for (UTC)' })
  timestamp_date: Date;
  @ApiProperty({ example: 'health', enum: ['health', 'school'] })
  entity_type: string;
  @ApiProperty({ description: "The facility's Giga ID" })
  giga_id: string;
  @ApiProperty({ nullable: true, description: 'Facility country (ISO2)' })
  country_code: string | null;
  @ApiProperty({
    description:
      'Device the pings came from: its app_instance_id, else ' +
      '"registration:<registration_id>", else its browser id',
    example: 'registration:42',
  })
  device_key: string;
  @ApiProperty({
    nullable: true,
    description:
      "The PC's device ID (schools only; null for other facility types)",
  })
  device_id: string | null;
  @ApiProperty({ nullable: true })
  registration_id: string | null;
  @ApiProperty({ nullable: true })
  app_instance_id: string | null;
  @ApiProperty({ description: 'Pings that were connected' })
  is_connected_true: number;
  @ApiProperty({ description: 'All pings of the day' })
  is_connected_all: number;
  @ApiProperty({ description: 'is_connected_true / is_connected_all, in %' })
  uptime: number;
  @ApiProperty({ nullable: true, description: 'Average latency in ms' })
  unloaded_latency_avg: number | null;
  @ApiProperty({ description: 'When the row was first written' })
  created_at: Date;
  @ApiProperty({
    description: 'When the row was last refreshed by the daily job',
  })
  updated_at: Date;
}

export class GetEntityPingRecordsResponseDto {
  @ApiProperty({ type: MetaDto })
  meta: MetaDto;
  @ApiProperty({ type: [EntityPingCheckDto] })
  data: EntityPingCheckDto[];
}
