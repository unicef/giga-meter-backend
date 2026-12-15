import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WhitelistReportController } from './whitelist-report.controller';
import { WhitelistReportService } from './whitelist-report.service';

/** Which countries this server whitelists, and its test schools. */
@Module({
  imports: [PrismaModule],
  controllers: [WhitelistReportController],
  providers: [WhitelistReportService],
  exports: [WhitelistReportService],
})
export class WhitelistReportModule {}
