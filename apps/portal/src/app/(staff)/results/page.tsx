import type { StaffReportDto } from '@hospital/shared';
import Link from 'next/link';
import { ActionForm } from '@/components/forms';
import { fmtDate, staffApi } from '@/lib/api';
import { releaseReport } from '../../actions';

const range = (lo: number | null, hi: number | null) =>
  lo !== null && hi !== null ? `${lo} – ${hi}` : hi !== null ? `< ${hi}` : lo !== null ? `> ${lo}` : '';
const tone = (f: string | null) => (f === 'NORMAL' ? 'good' : f === 'CRITICAL' ? 'bad' : f ? 'warn' : '');

export default async function ResultsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: s } = await searchParams;
  const status = s === 'released' ? 'released' : 'pending';
  const rows = await staffApi<StaffReportDto[]>(`/staff/reports?status=${status}`);
  return (
    <>
      <div className="head">
        <div>
          <h1 className="fade">Results</h1>
          <p className="muted fade" style={{ margin: 0 }}>Patients only see a result after a doctor releases it.</p>
        </div>
        <div className="row">
          <div className="tabs">
            <Link href="/results" className={status === 'pending' ? 'on' : ''}>Waiting</Link>
            <Link href="/results?status=released" className={status === 'released' ? 'on' : ''}>Released</Link>
          </div>
          <Link className="btn" href="/results/new">Add result</Link>
        </div>
      </div>
      {rows.length === 0 ? <div className="card muted">Nothing here.</div> : null}
      {rows.map((r) => (
        <div className="card stack" key={r.id}>
          <div className="head">
            <div>
              <h2>{r.title}</h2>
              <div className="muted">
                {r.patient.fullNameEn} · {r.patient.mrn ?? 'no MRN'} · {fmtDate(r.issuedAt)}{r.orderedBy ? ` · ordered by ${r.orderedBy}` : ''}
              </div>
            </div>
            {r.releasedAt ? <span className="badge good">Released {fmtDate(r.releasedAt)}</span> : <span className="badge warn">Waiting for doctor</span>}
          </div>
          <table>
            <thead><tr><th>Test</th><th>Value</th><th>Normal range</th><th>Flag</th></tr></thead>
            <tbody>
              {r.observations.map((o, i) => (
                <tr key={i}>
                  <td>{o.name}</td>
                  <td><strong>{o.value}</strong> {o.unit ?? ''}</td>
                  <td className="muted">{range(o.referenceLow, o.referenceHigh)}</td>
                  <td>{o.flag ? <span className={`badge ${tone(o.flag)}`}>{o.flag.toLowerCase()}</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!r.releasedAt ? (
            <ActionForm action={releaseReport.bind(null, r.id)} submit="Release to patient">
              <label>
                Note to the patient (optional, shown in the app)
                <textarea name="doctorNote" maxLength={1000} style={{ minHeight: 70, fontFamily: 'inherit', fontSize: 14 }} />
              </label>
            </ActionForm>
          ) : null}
        </div>
      ))}
    </>
  );
}
