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
  orderedBy: string | null;
  hasPdf: boolean;
  abnormalCount: number;
  observations: ObservationDto[];
}

export interface ReportDetailDto extends ReportSummaryDto {
  doctorNote: string | null;
  releasedBy: string | null;
}

export interface TrendPoint {
  reportId: string;
  issuedAt: string;
  value: string;
  unit: string | null;
  flag: ObservationFlag | null;
  referenceLow: number | null;
  referenceHigh: number | null;
  doctorNote: string | null;
  releasedBy: string | null;
}
