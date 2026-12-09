import { describe, expect, it } from 'vitest';
import { doseTimes, mapFhirBundle, normalisePhone, type FhirBundle } from './fhir-mapper.js';
import { parseHl7 } from './hl7.js';

const bundle = {
  resourceType: 'Bundle',
  entry: [
    {
      resource: {
        resourceType: 'Patient',
        id: 'p1',
        identifier: [
          { system: 'urn:qa:qid', value: '28463400001' },
          { type: { coding: [{ code: 'MR' }] }, value: 'HMC-1001' },
        ],
        name: [{ given: ['Fatima'], family: 'Al-Thani' }, { text: 'فاطمة آل ثاني' }],
        birthDate: '1990-04-02',
        gender: 'female',
        telecom: [{ system: 'phone', value: '5512 3456' }],
      },
    },
    {
      resource: {
        resourceType: 'DiagnosticReport',
        id: 'r1',
        status: 'final',
        code: { text: 'HbA1c' },
        subject: { reference: 'Patient/p1' },
        issued: '2026-12-01T08:00:00Z',
        result: [{ reference: 'Observation/o1' }],
      },
    },
    {
      resource: {
        resourceType: 'Observation',
        id: 'o1',
        code: { coding: [{ system: 'http://loinc.org', code: '4548-4', display: 'HbA1c' }] },
        valueQuantity: { value: 7.1, unit: '%' },
        referenceRange: [{ low: { value: 4 }, high: { value: 5.6 } }],
        interpretation: [{ coding: [{ code: 'H' }] }],
      },
    },
    {
      resource: {
        resourceType: 'MedicationRequest',
        id: 'm1',
        status: 'active',
        subject: { reference: 'Patient/p1' },
        medicationCodeableConcept: { text: 'Metformin 500 mg' },
        dosageInstruction: [{ timing: { repeat: { frequency: 2, period: 1, periodUnit: 'd' } } }],
      },
    },
  ],
} as FhirBundle;

describe('FHIR mapper', () => {
  it('maps patient, report with observations, and medicine', () => {
    const b = mapFhirBundle(bundle, 'hmc');
    expect(b.errors).toEqual([]);
    expect(b.patients[0]).toMatchObject({ qid: '28463400001', mrn: 'HMC-1001', fullNameEn: 'Fatima Al-Thani', fullNameAr: 'فاطمة آل ثاني', phone: '+97455123456' });
    expect(b.reports[0]).toMatchObject({ sourceId: 'hmc:DiagnosticReport/r1', patientKey: 'Patient/p1', status: 'FINAL' });
    expect(b.reports[0]!.observations[0]).toMatchObject({ code: '4548-4', value: '7.1', flag: 'HIGH', referenceHigh: 5.6 });
    expect(b.medicines[0]).toMatchObject({ drugName: 'Metformin 500 mg', doseTimes: ['08:00', '20:00'] });
  });

  it('reads dose times and phone numbers', () => {
    expect(doseTimes({ repeat: { timeOfDay: ['21:00:00', '09:00:00'] } })).toEqual(['09:00', '21:00']);
    expect(doseTimes({ repeat: { when: ['MORN', 'EVE'] } })).toEqual(['08:00', '19:00']);
    expect(normalisePhone('00974 3312 4455')).toBe('+97433124455');
    expect(normalisePhone('12345')).toBeUndefined();
  });
});

describe('HL7 v2 parser', () => {
  const msg = [
    'MSH|^~\\&|LIS|HMC|APP|CLINIC|20261201083000||ORU^R01|MSG001|P|2.5',
    'PID|1||HMC-1001^^^HMC^MR~28463400001^^^MOI^NI||Al-Thani^Fatima||19900402|F|||||55123456',
    'OBR|1|ORD1|FIL1|LIPID^Lipid panel|||20261201070000|||||||||D1^Hassan^Mona||||||20261201080000|||F',
    'OBX|1|NM|2093-3^Cholesterol||6.2|mmol/L|<5.2|H|||F',
    'OBX|2|NM|2085-9^HDL||1.4|mmol/L|1.0-2.0|N|||F',
  ].join('\r');

  it('parses an ORU^R01 lab result', () => {
    const b = parseHl7(msg, 'lis');
    expect(b.errors).toEqual([]);
    expect(b.patients[0]).toMatchObject({ mrn: 'HMC-1001', qid: '28463400001', fullNameEn: 'Fatima Al-Thani', dateOfBirth: '1990-04-02', gender: 'FEMALE', phone: '+97455123456' });
    expect(b.reports[0]).toMatchObject({ sourceId: 'lis:MSG001:FIL1', title: 'Lipid panel', status: 'FINAL', orderedBy: 'Mona Hassan' });
    expect(b.reports[0]!.issuedAt.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(b.reports[0]!.observations).toEqual([
      expect.objectContaining({ code: '2093-3', value: '6.2', referenceHigh: 5.2, flag: 'HIGH' }),
      expect.objectContaining({ code: '2085-9', referenceLow: 1, referenceHigh: 2, flag: 'NORMAL' }),
    ]);
  });

  it('reports non-ORU messages', () => {
    expect(parseHl7('MSH|^~\\&|A|B|C|D|2026||ADT^A01|X1|P|2.5', 'x').errors[0]).toMatch(/not ORU/);
  });
});
