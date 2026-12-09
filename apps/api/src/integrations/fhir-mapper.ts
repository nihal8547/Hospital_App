import type { NormBatch, NormMedicine, NormObservation, NormPatient, NormReport } from './normalized.js';

/* Minimal FHIR R4 shapes: only the fields we read. Everything is optional because
   other systems fill FHIR resources very differently. */
type Coding = { system?: string; code?: string; display?: string };
type CodeableConcept = { coding?: Coding[]; text?: string };
type Reference = { reference?: string; display?: string };
type Quantity = { value?: number; unit?: string; code?: string };
interface Resource {
  resourceType: string;
  id?: string;
  [key: string]: unknown;
}
export interface FhirBundle {
  resourceType: 'Bundle';
  entry?: { fullUrl?: string; resource?: Resource }[];
}

const QID_SYSTEMS = [/qid/i, /qatar.*id/i, /moi\.gov\.qa/i, /national-id/i];
const ARABIC = /[؀-ۿ]/;

const text = (c?: CodeableConcept) => c?.text ?? c?.coding?.find((x) => x.display)?.display ?? c?.coding?.[0]?.code ?? '';
const codeOf = (c?: CodeableConcept) => c?.coding?.find((x) => /loinc/i.test(x.system ?? ''))?.code ?? c?.coding?.[0]?.code ?? text(c);
const refId = (r?: Reference) => r?.reference?.split('/').pop();

function joinName(n: { text?: string; given?: string[]; family?: string }): string {
  return (n.text ?? [...(n.given ?? []), n.family ?? ''].join(' ')).trim();
}

export function mapPatient(r: Resource): NormPatient | string {
  const ids = (r.identifier as { system?: string; value?: string; type?: CodeableConcept }[] | undefined) ?? [];
  const qid = ids.find((i) => QID_SYSTEMS.some((rx) => rx.test(i.system ?? '')) || /national|qid/i.test(text(i.type)))?.value;
  const mrn = ids.find((i) => i.type?.coding?.some((c) => c.code === 'MR') || /mrn/i.test(i.system ?? ''))?.value;
  const names = ((r.name as { text?: string; given?: string[]; family?: string }[] | undefined) ?? []).map(joinName).filter(Boolean);
  const fullNameEn = names.find((n) => !ARABIC.test(n)) ?? names[0];
  if (!fullNameEn) return `Patient ${r.id ?? '?'}: no name`;
  const gender = r.gender === 'male' ? 'MALE' : r.gender === 'female' ? 'FEMALE' : undefined;
  const phone = ((r.telecom as { system?: string; value?: string }[] | undefined) ?? []).find((t) => t.system === 'phone')?.value;
  return {
    key: `Patient/${r.id ?? ''}`,
    qid: qid && /^\d{11}$/.test(qid) ? qid : undefined,
    mrn,
    fullNameEn,
    fullNameAr: names.find((n) => ARABIC.test(n)),
    dateOfBirth: typeof r.birthDate === 'string' ? r.birthDate : undefined,
    gender,
    phone: phone ? normalisePhone(phone) : undefined,
  };
}

/** Turns local Qatar numbers ("5512 3456", "00974...") into +974XXXXXXXX. */
export function normalisePhone(raw: string): string | undefined {
  const digits = raw.replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (/^\+974[3567]\d{7}$/.test(digits)) return digits;
  if (/^[3567]\d{7}$/.test(digits)) return `+974${digits}`;
  return undefined;
}

export function flagFromInterpretation(c?: CodeableConcept[]): NormObservation['flag'] {
  const code = c?.[0]?.coding?.[0]?.code?.toUpperCase();
  if (!code) return undefined;
  if (code === 'HH' || code === 'LL' || code === 'AA') return 'CRITICAL';
  if (code === 'H' || code === 'HU') return 'HIGH';
  if (code === 'L' || code === 'LU') return 'LOW';
  if (code === 'N') return 'NORMAL';
  return undefined;
}

export function mapObservation(r: Resource): NormObservation | null {
  const q = r.valueQuantity as Quantity | undefined;
  const value = q?.value !== undefined ? String(q.value) : (r.valueString as string | undefined) ?? text(r.valueCodeableConcept as CodeableConcept);
  if (!value) return null;
  const range = (r.referenceRange as { low?: Quantity; high?: Quantity }[] | undefined)?.[0];
  return {
    code: codeOf(r.code as CodeableConcept),
    name: text(r.code as CodeableConcept),
    value,
    unit: q?.unit ?? q?.code,
    referenceLow: range?.low?.value,
    referenceHigh: range?.high?.value,
    flag: flagFromInterpretation(r.interpretation as CodeableConcept[]),
  };
}

const REPORT_STATUS: Record<string, NormReport['status']> = {
  registered: 'PRELIMINARY',
  partial: 'PRELIMINARY',
  preliminary: 'PRELIMINARY',
  final: 'FINAL',
  amended: 'FINAL',
  corrected: 'FINAL',
  appended: 'FINAL',
  'entered-in-error': 'ENTERED_IN_ERROR',
};

function category(r: Resource): NormReport['category'] {
  const codes = ((r.category as CodeableConcept[] | undefined) ?? []).flatMap((c) => c.coding?.map((x) => x.code) ?? []);
  if (codes.some((c) => c === 'LAB' || c === 'laboratory')) return 'LAB';
  if (codes.some((c) => c === 'RAD' || c === 'imaging')) return 'RADIOLOGY';
  return codes.length ? 'OTHER' : 'LAB';
}

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d/;
const WHEN_DEFAULTS: Record<string, string> = { MORN: '08:00', NOON: '13:00', AFT: '15:00', EVE: '19:00', NIGHT: '21:00', HS: '22:00' };

/** Dose times from timing.repeat: explicit timeOfDay, then "when" codes, then spread over the day. */
export function doseTimes(timing?: { repeat?: { frequency?: number; period?: number; periodUnit?: string; timeOfDay?: string[]; when?: string[] } }): string[] {
  const rep = timing?.repeat;
  if (!rep) return [];
  const explicit = (rep.timeOfDay ?? []).filter((t) => TIME_OF_DAY.test(t)).map((t) => t.slice(0, 5));
  if (explicit.length) return explicit.sort();
  const fromWhen = (rep.when ?? []).map((w) => WHEN_DEFAULTS[w]).filter((t): t is string => Boolean(t));
  if (fromWhen.length) return [...new Set(fromWhen)].sort();
  if (rep.periodUnit === 'd' && (rep.period ?? 1) === 1 && rep.frequency) {
    const spread: Record<number, string[]> = { 1: ['08:00'], 2: ['08:00', '20:00'], 3: ['08:00', '14:00', '20:00'], 4: ['06:00', '12:00', '18:00', '22:00'] };
    return spread[rep.frequency] ?? [];
  }
  return [];
}

export function mapMedicationRequest(r: Resource, patientKey: string, source: string): NormMedicine | string {
  const drugName = text(r.medicationCodeableConcept as CodeableConcept) || (r.medicationReference as Reference | undefined)?.display;
  if (!drugName) return `MedicationRequest ${r.id ?? '?'}: no drug name`;
  const status = typeof r.status === 'string' ? r.status : undefined;
  if (status && !['active', 'completed', 'on-hold'].includes(status)) return `MedicationRequest ${r.id ?? '?'}: status ${status} skipped`;
  const di = (r.dosageInstruction as { text?: string; timing?: Parameters<typeof doseTimes>[0] & { code?: CodeableConcept }; doseAndRate?: { doseQuantity?: Quantity }[] }[] | undefined)?.[0];
  const dq = di?.doseAndRate?.[0]?.doseQuantity;
  const disp = r.dispenseRequest as { numberOfRepeatsAllowed?: number; validityPeriod?: { end?: string }; expectedSupplyDuration?: Quantity } | undefined;
  const authored = typeof r.authoredOn === 'string' ? new Date(r.authoredOn) : new Date();
  const durationDays = disp?.expectedSupplyDuration?.value;
  const endsAt = disp?.validityPeriod?.end
    ? new Date(disp.validityPeriod.end)
    : durationDays
      ? new Date(authored.getTime() + durationDays * 86_400_000)
      : undefined;
  return {
    sourceId: `${source}:MedicationRequest/${r.id ?? ''}`,
    patientKey,
    drugName,
    dose: dq?.value !== undefined ? `${dq.value} ${dq.unit ?? ''}`.trim() : (di?.text ?? 'As directed'),
    frequency: text(di?.timing?.code) || di?.text || 'As directed',
    doseTimes: doseTimes(di?.timing),
    durationDays,
    instructions: di?.text,
    prescribedBy: (r.requester as Reference | undefined)?.display ?? 'External prescriber',
    prescribedAt: authored,
    endsAt,
    refillsLeft: disp?.numberOfRepeatsAllowed ?? 0,
  };
}

/** Maps a FHIR R4 Bundle (searchset, collection, transaction or $everything output). */
export function mapFhirBundle(bundle: FhirBundle, source: string): NormBatch {
  const out: NormBatch = { patients: [], reports: [], medicines: [], errors: [] };
  if (bundle?.resourceType !== 'Bundle') {
    out.errors.push('Not a FHIR Bundle.');
    return out;
  }
  const resources = (bundle.entry ?? []).map((e) => e.resource).filter((r): r is Resource => Boolean(r?.resourceType));
  const observations = new Map<string, Resource>();
  for (const r of resources) if (r.resourceType === 'Observation' && r.id) observations.set(r.id, r);

  for (const r of resources) {
    if (r.resourceType !== 'Patient') continue;
    const p = mapPatient(r);
    if (typeof p === 'string') out.errors.push(p);
    else out.patients.push(p);
  }

  for (const r of resources) {
    if (r.resourceType === 'DiagnosticReport') {
      const patientKey = `Patient/${refId(r.subject as Reference) ?? ''}`;
      const obs = ((r.result as Reference[] | undefined) ?? [])
        .map((ref) => observations.get(refId(ref) ?? ''))
        .map((o) => (o ? mapObservation(o) : null))
        .filter((o): o is NormObservation => o !== null);
      const issued = (r.issued as string | undefined) ?? (r.effectiveDateTime as string | undefined);
      out.reports.push({
        sourceId: `${source}:DiagnosticReport/${r.id ?? ''}`,
        patientKey,
        title: text(r.code as CodeableConcept) || 'Report',
        category: category(r),
        status: REPORT_STATUS[r.status as string] ?? 'PRELIMINARY',
        issuedAt: issued ? new Date(issued) : new Date(),
        orderedBy: ((r.performer as Reference[] | undefined) ?? [])[0]?.display,
        observations: obs,
      });
    } else if (r.resourceType === 'MedicationRequest') {
      const m = mapMedicationRequest(r, `Patient/${refId(r.subject as Reference) ?? ''}`, source);
      if (typeof m === 'string') out.errors.push(m);
      else out.medicines.push(m);
    }
  }
  return out;
}
