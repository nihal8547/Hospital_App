import type { EmrConnectionDto } from '@hospital/shared';
import Link from 'next/link';
import { ActionForm } from '@/components/forms';
import { ApiError, fmtDateTime, staffApi } from '@/lib/api';
import { importFhir, importHl7, pullFromEmr } from '../../actions';

interface ImportLog { id: string; source: string; format: string; trigger: string; patients: number; reports: number; medicines: number; skipped: number; errors: string[]; createdAt: string }

export default async function EmrPage() {
  // LAB users may post HL7 but not see connections or history (ADMIN only).
  let connections: EmrConnectionDto[] | null = null;
  let history: ImportLog[] | null = null;
  try {
    [connections, history] = await Promise.all([staffApi<EmrConnectionDto[]>('/staff/integrations/connections'), staffApi<ImportLog[]>('/staff/integrations/imports')]);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 403)) throw e;
  }
  return (
    <>
      <div>
        <h1 className="fade">EMR import</h1>
        <p className="muted fade" style={{ margin: 0 }}>
          Bring patients, lab results and prescriptions in from other systems (FHIR R4 or HL7 v2). Patients are matched by QID, then MRN.
          Imported results stay hidden from patients until a doctor releases them. Sending the same data again does not create duplicates.
        </p>
      </div>

      {connections ? (
        <div className="card stack">
          <h2>Pull from a connected EMR</h2>
          {connections.filter((c) => c.baseUrl && c.active).length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No EMR is connected yet. <Link href="/integrations/connections/new">Connect one</Link>.</p>
          ) : (
            <ActionForm action={pullFromEmr} submit="Pull patient record">
              <div className="row">
                <label>
                  System
                  <select name="connection">
                    {connections.filter((c) => c.baseUrl && c.active).map((c) => <option key={c.id} value={c.id}>{c.name} ({new URL(c.baseUrl!).host})</option>)}
                  </select>
                </label>
                <label>
                  Patient identifier (QID or MRN)
                  <input name="identifier" required placeholder="28935600101" />
                </label>
              </div>
            </ActionForm>
          )}
        </div>
      ) : null}

      <div className="grid2">
        {connections ? (
          <div className="card">
            <ActionForm action={importFhir} submit="Import FHIR bundle" resetOnSuccess>
              <h2>FHIR R4 bundle</h2>
              <label>Source name<input name="source" required pattern="[A-Za-z0-9_\-]{2,32}" placeholder="hmc" /></label>
              <label>Upload .json<input type="file" name="file" accept="application/json,application/fhir+json,.json" /></label>
              <label>…or paste JSON<textarea name="json" placeholder='{"resourceType":"Bundle","entry":[…]}' /></label>
            </ActionForm>
          </div>
        ) : null}
        <div className="card">
          <ActionForm action={importHl7} submit="Import HL7 results" resetOnSuccess>
            <h2>HL7 v2 lab results (ORU^R01)</h2>
            <label>Source name<input name="source" required pattern="[A-Za-z0-9_\-]{2,32}" placeholder="lis" /></label>
            <label>Paste messages<textarea name="hl7" required placeholder={'MSH|^~\\&|LIS|LAB|…\nPID|1||…\nOBR|1|…\nOBX|1|NM|…'} /></label>
          </ActionForm>
        </div>
      </div>

      {history ? (
        <div className="card">
          <h2 style={{ marginBottom: 8 }}>Import history</h2>
          {history.length === 0 ? (
            <p className="muted">No imports yet.</p>
          ) : (
            <table>
              <thead><tr><th>When</th><th>Source</th><th>New patients</th><th>Reports</th><th>Medicines</th><th>Skipped</th><th>Notes</th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td>{fmtDateTime(h.createdAt)}</td>
                    <td>{h.source} <span className="badge">{h.format}</span> <span className="badge">{h.trigger}</span></td>
                    <td>{h.patients}</td>
                    <td>{h.reports}</td>
                    <td>{h.medicines}</td>
                    <td>{h.skipped}</td>
                    <td className="muted">{h.errors.slice(0, 3).join(' | ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </>
  );
}
