import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FeatureFlagDto, SchoolMasterDto } from './school-master.dto';
import { plainToInstance } from 'class-transformer';
import { school } from '@prisma/client';
import { schoolMasterSelect } from './school-master.constant';

@Injectable()
export class SchoolMasterService {
  constructor(private prisma: PrismaService) { }

  async checkSchool(
    country_code: string,
    school_id: string,
  ): Promise<SchoolMasterDto[]> {
    // The app sends the ID as typed: a space before or after it would
    // otherwise make a correct ID come back as not found.
    const schoolId = school_id.trim();
    const schools = await this.prisma.school.findMany({
      where: {
        external_id: { equals: schoolId, mode: 'insensitive' },
        country_code,
        deleted: null,
      },
      select: schoolMasterSelect
    });
    return (await schools).map(this.toDto);
  }

  async flagsByGigaId(giga_id_school: string): Promise<FeatureFlagDto> {
    const query = {
      where: {
        giga_id_school,
      },
      select: schoolMasterSelect
    };

    const school = await this.prisma.school.findFirstOrThrow(query);
    let flags = plainToInstance(FeatureFlagDto, school?.feature_flags);

    // If flags is null/undefined, initialize with default pingService: true
    if (!flags) {
      flags = new FeatureFlagDto();
      flags.pingService = true;
    } else {
      // Ensure pingService defaults to true unless explicitly set to false
      if (flags.pingService !== false) {
        flags.pingService = true;
      }
    }

    return flags;
  }

  async setFlagsByGigaId(
    giga_id_school: string,
    flagDto: FeatureFlagDto,
  ): Promise<boolean> {
    const school = await this.prisma.school.findFirstOrThrow({
      where: { giga_id_school },
      select: schoolMasterSelect
    });
    if (school) {
      const updatedSchool = this.updateFlags(school, flagDto);
      await this.prisma.school.update({
        where: { id: school.id },
        data: updatedSchool,
      });
      return true;
    }
    return false;
  }

  private toDto(school: school): SchoolMasterDto {
    return {
      id: parseInt(school.id.toString()),
      school_id: school.external_id,
      code: '',
      name: school.name,
      country_id: school.country_id,
      country: school.country_code,
      location_id: school.location_id,
      address: school.address,
      email: school.email,
      postal_code: school.postal_code,
      education_level: school.education_level,
      environment: school.environment,
      admin_1_name: school.admin_1_name,
      admin_2_name: school.admin_2_name,
      admin_3_name: school.admin_3_name,
      admin_4_name: school.admin_4_name,
      giga_id_school: school.giga_id_school,
    };
  }

  private updateFlags(school: school, flags: FeatureFlagDto): any {
    return { ...school, feature_flags: flags };
  }
}
