export type ObservationFlag = 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';

export interface ObservationDto {
  id: string;
  code: string;
  name: string;
  value: string;
  unit: string | null;
  referenceLow: number | null;
  referenceHigh: number | null;
  flag: ObservationFlag | null;
}

export interface ReportSummaryDto {
  id: string;
  title: string;
  category: 'LAB' | 'RADIOLOGY' | 'OTHER';
  issuedAt: string;
  releasedAt: string;
  hasPdf: boolean;
}

export interface ReportDetailDto extends ReportSummaryDto {
  observations: ObservationDto[];
}
