import type { NormBatch, NormObservation, NormPatient } from './normalized.js';
import { normalisePhone } from './fhir-mapper.js';

/** HL7 v2 ORU^R01 (lab results) parser. Handles one or more messages in one text. */

interface Delims {
  field: string;
  comp: string;
  rep: string;
}

function hl7Time(ts?: string): Date | undefined {
  const m = ts?.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return undefined;
  // HL7 timestamps without a zone are taken as Qatar local time (UTC+3).
  const [, y, mo, d, h = '00', mi = '00', s = '00'] = m;
  return new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}+03:00`);
}

const FLAG: Record<string, NormObservation['flag']> = { H: 'HIGH', L: 'LOW', N: 'NORMAL', HH: 'CRITICAL', LL: 'CRITICAL', AA: 'CRITICAL', A: 'HIGH' };

function parseRange(r?: string): { low?: number; high?: number } {
  const m = r?.match(/^\s*(-?[\d.]+)?\s*-\s*(-?[\d.]+)?\s*$/);
  if (m) return { low: m[1] ? Number(m[1]) : undefined, high: m[2] ? Number(m[2]) : undefined };
  const lt = r?.match(/^\s*<\s*(-?[\d.]+)/);
  if (lt) return { high: Number(lt[1]) };
  const gt = r?.match(/^\s*>\s*(-?[\d.]+)/);
  if (gt) return { low: Number(gt[1]) };
  return {};
}

export function parseHl7(raw: string, source: string): NormBatch {
  const out: NormBatch = { patients: [], reports: [], medicines: [], errors: [] };
  const segments = raw.replace(/\r\n|\n/g, '\r').split('\r').map((s) => s.trim()).filter(Boolean);
  let d: Delims = { field: '|', comp: '^', rep: '~' };
  let msgId = '';
  let patient: NormPatient | undefined;
  let report: NormBatch['reports'][number] | undefined;
  let obr = 0;

  const f = (seg: string[], i: number) => seg[i] ?? '';
  const c = (field: string, i: number) => field.split(d.comp)[i] ?? '';

  for (const line of segments) {
    const type = line.slice(0, 3);
    if (type === 'MSH') {
      d = { field: line[3] ?? '|', comp: line[4] ?? '^', rep: line[5] ?? '~' };
      // MSH-1 is the separator itself, so MSH fields are offset by one.
      const seg = line.split(d.field);
      msgId = f(seg, 9);
      const msgType = f(seg, 8);
      if (!msgType.startsWith('ORU')) out.errors.push(`Message ${msgId || '?'}: type ${msgType || '?'} is not ORU, skipped`);
      patient = undefined;
      report = undefined;
      obr = 0;
      continue;
    }
    const seg = line.split(d.field);
    if (type === 'PID') {
      const ids = f(seg, 3).split(d.rep);
      let mrn: string | undefined;
      let qid: string | undefined;
      for (const id of ids) {
        const value = c(id, 0);
        const kind = c(id, 4).toUpperCase();
        if (kind === 'MR' || (!mrn && !kind)) mrn = value;
        if (kind === 'NI' || kind === 'NNQAT' || kind === 'QID' || kind === 'SS') qid = value;
      }
      const name = f(seg, 5).split(d.rep)[0] ?? '';
      const fullNameEn = [c(name, 1), c(name, 2), c(name, 0)].filter(Boolean).join(' ');
      const dob = f(seg, 7);
      const sex = f(seg, 8);
      const phone = c(f(seg, 13).split(d.rep)[0] ?? '', 0);
      if (!fullNameEn) {
        out.errors.push(`Message ${msgId}: PID without a name`);
        continue;
      }
      patient = {
        key: `${msgId}:PID`,
        mrn,
        qid: qid && /^\d{11}$/.test(qid) ? qid : undefined,
        fullNameEn,
        dateOfBirth: dob.length >= 8 ? `${dob.slice(0, 4)}-${dob.slice(4, 6)}-${dob.slice(6, 8)}` : undefined,
        gender: sex === 'M' ? 'MALE' : sex === 'F' ? 'FEMALE' : undefined,
        phone: phone ? normalisePhone(phone) : undefined,
      };
      out.patients.push(patient);
    } else if (type === 'OBR') {
      if (!patient) {
        out.errors.push(`Message ${msgId}: OBR before PID`);
        continue;
      }
      obr += 1;
      const svc = f(seg, 4);
      const resultStatus = f(seg, 25);
      const orderer = f(seg, 16).split(d.rep)[0] ?? '';
      report = {
        sourceId: `${source}:${msgId}:${f(seg, 3) ? c(f(seg, 3), 0) : obr}`,
        patientKey: patient.key,
        title: c(svc, 1) || c(svc, 0) || 'Lab report',
        category: 'LAB',
        status: resultStatus === 'F' || resultStatus === 'C' ? 'FINAL' : resultStatus === 'X' ? 'ENTERED_IN_ERROR' : 'PRELIMINARY',
        issuedAt: hl7Time(f(seg, 22)) ?? hl7Time(f(seg, 7)) ?? new Date(),
        orderedBy: orderer ? [c(orderer, 2), c(orderer, 1)].filter(Boolean).join(' ').trim() || undefined : undefined,
        observations: [],
      };
      out.reports.push(report);
    } else if (type === 'OBX') {
      if (!report) {
        out.errors.push(`Message ${msgId}: OBX before OBR`);
        continue;
      }
      if (f(seg, 11) === 'W') continue; // result withdrawn
      const id = f(seg, 3);
      const value = f(seg, 5);
      if (!value) continue;
      const range = parseRange(f(seg, 7));
      report.observations.push({
        code: c(id, 0),
        name: c(id, 1) || c(id, 0),
        value,
        unit: c(f(seg, 6), 0) || undefined,
        referenceLow: range.low,
        referenceHigh: range.high,
        flag: FLAG[f(seg, 8).toUpperCase()],
      });
    }
  }
  if (!out.patients.length && !out.errors.length) out.errors.push('No HL7 messages found.');
  return out;
}
