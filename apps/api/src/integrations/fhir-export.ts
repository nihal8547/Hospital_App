import type { Prisma } from '../generated/prisma/client.js';

/** Our records as FHIR R4 resources, for outside systems. */

type PatientRow = Prisma.PatientGetPayload<object>;
type ReportRow = Prisma.DiagnosticReportGetPayload<{ include: { observations: true } }>;
type RxRow = Prisma.PrescriptionGetPayload<object>;
type ApptRow = Prisma.AppointmentGetPayload<{ include: { slot: { include: { practitioner: true; branch: true } } } }>;

const QID_SYSTEM = 'urn:qa:moi:qid';
const MRN_SYSTEM = 'urn:clinic:mrn';

export function patientResource(p: PatientRow) {
  return {
    resourceType: 'Patient',
    id: p.id,
    identifier: [
      ...(p.qid ? [{ system: QID_SYSTEM, value: p.qid }] : []),
      ...(p.mrn ? [{ system: MRN_SYSTEM, type: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0203', code: 'MR' }] }, value: p.mrn }] : []),
    ],
    name: [{ text: p.fullNameEn }, ...(p.fullNameAr ? [{ text: p.fullNameAr }] : [])],
    gender: p.gender === 'MALE' ? 'male' : 'female',
    birthDate: p.dateOfBirth.toISOString().slice(0, 10),
    ...(p.phone ? { telecom: [{ system: 'phone', value: p.phone }] } : {}),
  };
}

const INTERP: Record<string, string> = { LOW: 'L', NORMAL: 'N', HIGH: 'H', CRITICAL: 'AA' };

export function reportResources(r: ReportRow) {
  const observations = r.observations.map((o) => {
    const n = Number(o.value);
    return {
      resourceType: 'Observation',
      id: o.id,
      status: 'final',
      code: { coding: [{ system: 'http://loinc.org', code: o.code, display: o.name }], text: o.name },
      subject: { reference: `Patient/${r.patientId}` },
      ...(Number.isFinite(n) ? { valueQuantity: { value: n, unit: o.unit ?? undefined } } : { valueString: o.value }),
      ...(o.referenceLow !== null || o.referenceHigh !== null
        ? { referenceRange: [{ ...(o.referenceLow !== null ? { low: { value: o.referenceLow, unit: o.unit ?? undefined } } : {}), ...(o.referenceHigh !== null ? { high: { value: o.referenceHigh, unit: o.unit ?? undefined } } : {}) }] }
        : {}),
      ...(o.flag ? { interpretation: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation', code: INTERP[o.flag] }] }] } : {}),
    };
  });
  const report = {
    resourceType: 'DiagnosticReport',
    id: r.id,
    status: r.status === 'PRELIMINARY' ? 'preliminary' : 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v2-0074', code: r.category === 'RADIOLOGY' ? 'RAD' : r.category === 'LAB' ? 'LAB' : 'OTH' }] }],
    code: { text: r.title },
    subject: { reference: `Patient/${r.patientId}` },
    issued: r.issuedAt.toISOString(),
    ...(r.orderedBy ? { performer: [{ display: r.orderedBy }] } : {}),
    ...(r.doctorNote ? { conclusion: r.doctorNote } : {}),
    result: observations.map((o) => ({ reference: `Observation/${o.id}` })),
  };
  return [report, ...observations];
}

export function medicationRequestResource(m: RxRow) {
  return {
    resourceType: 'MedicationRequest',
    id: m.id,
    status: !m.endsAt || m.endsAt > new Date() ? 'active' : 'completed',
    intent: 'order',
    medicationCodeableConcept: { text: m.drugName },
    subject: { reference: `Patient/${m.patientId}` },
    authoredOn: m.prescribedAt.toISOString(),
    requester: { display: m.prescribedBy },
    dosageInstruction: [{ text: [m.dose, m.frequency, m.instructions].filter(Boolean).join('. '), timing: { repeat: { timeOfDay: m.doseTimes.map((t) => `${t}:00`) } } }],
    dispenseRequest: { numberOfRepeatsAllowed: m.refillsLeft, ...(m.endsAt ? { validityPeriod: { end: m.endsAt.toISOString() } } : {}) },
  };
}

const APPT_STATUS: Record<string, string> = { HELD: 'pending', BOOKED: 'booked', CANCELLED: 'cancelled', COMPLETED: 'fulfilled', NO_SHOW: 'noshow' };

export function appointmentResource(a: ApptRow) {
  return {
    resourceType: 'Appointment',
    id: a.id,
    status: a.checkedInAt && a.status === 'BOOKED' ? 'arrived' : APPT_STATUS[a.status],
    serviceType: [{ text: a.slot.practitioner.specialty }],
    start: a.slot.startsAt.toISOString(),
    end: a.slot.endsAt.toISOString(),
    ...(a.bookingRef ? { identifier: [{ system: 'urn:clinic:booking', value: a.bookingRef }] } : {}),
    participant: [
      { actor: { reference: `Patient/${a.patientId}` }, status: 'accepted' },
      { actor: { display: a.slot.practitioner.nameEn }, status: 'accepted' },
      { actor: { display: a.slot.branch.nameEn }, status: 'accepted' },
    ],
  };
}

export const bundle = (type: 'searchset' | 'collection', resources: object[]) => ({
  resourceType: 'Bundle',
  type,
  total: resources.length,
  entry: resources.map((resource) => ({ resource })),
});
