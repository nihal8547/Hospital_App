/** EMR data in one shape, whatever it came in as (FHIR R4 or HL7 v2). */

export interface NormPatient {
  /** Key used by reports and medicines in the same import to point at this patient. */
  key: string;
  qid?: string;
  mrn?: string;
  fullNameEn: string;
  fullNameAr?: string;
  dateOfBirth?: string;
  gender?: 'MALE' | 'FEMALE';
  phone?: string;
}

export interface NormObservation {
  code: string;
  name: string;
  value: string;
  unit?: string;
  referenceLow?: number;
  referenceHigh?: number;
  flag?: 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
}

export interface NormReport {
  sourceId: string;
  patientKey: string;
  title: string;
  category: 'LAB' | 'RADIOLOGY' | 'OTHER';
  status: 'PRELIMINARY' | 'FINAL' | 'ENTERED_IN_ERROR';
  issuedAt: Date;
  orderedBy?: string;
  observations: NormObservation[];
}

export interface NormMedicine {
  sourceId: string;
  patientKey: string;
  drugName: string;
  dose: string;
  frequency: string;
  doseTimes: string[];
  durationDays?: number;
  instructions?: string;
  prescribedBy: string;
  prescribedAt: Date;
  endsAt?: Date;
  refillsLeft: number;
}

export interface NormBatch {
  patients: NormPatient[];
  reports: NormReport[];
  medicines: NormMedicine[];
  errors: string[];
}
