import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import type { ReportDetailDto, ReportSummaryDto } from '@hospital/shared';
import { AuthGuard, CurrentUser, type AuthUser } from '../auth/auth.guard.js';
import { ResultsService, type TrendPoint } from './results.service.js';

@Controller('patients/:patientId')
@UseGuards(AuthGuard)
export class ResultsController {
  constructor(private readonly results: ResultsService) {}

  @Get('reports')
  list(@CurrentUser() user: AuthUser, @Param('patientId', new ParseUUIDPipe()) patientId: string): Promise<ReportSummaryDto[]> {
    return this.results.list(user.accountId, patientId);
  }

  @Get('reports/:reportId')
  detail(
    @CurrentUser() user: AuthUser,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
    @Param('reportId', new ParseUUIDPipe()) reportId: string,
  ): Promise<ReportDetailDto> {
    return this.results.detail(user.accountId, patientId, reportId);
  }

  @Get('observations/:code/trend')
  trend(
    @CurrentUser() user: AuthUser,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
    @Param('code') code: string,
  ): Promise<TrendPoint[]> {
    return this.results.trend(user.accountId, patientId, code);
  }
}
