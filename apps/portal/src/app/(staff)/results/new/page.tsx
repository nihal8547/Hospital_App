import Link from 'next/link';
import { ActionForm } from '@/components/forms';
import { staffApi } from '@/lib/api';
import { createReport } from '../../../actions';

interface PatientHit { id: string; fullNameEn: string; dateOfBirth: string; mrn: string | null }

export default async function NewResultPage({ searchParams }: { searchParams: Promise<{ q?: string; patientId?: string }> }) {
  const { q = '', patientId } = await searchParams;
  const hits = q.trim().length >= 2 ? await staffApi<PatientHit[]>(`/staff/patients?q=${encodeURIComponent(q)}`) : [];
  const chosen = hits.find((h) => h.id === patientId);
  return (
    <>
      <h1 className="fade">Add lab result</h1>
      <div className="card stack">
        <h2>1. Patient</h2>
        <form className="row">
          <input name="q" defaultValue={q} placeholder="Name, QID, MRN or phone" style={{ minWidth: 280 }} />
          <button className="btn ghost">Search</button>
        </form>
        {hits.length ? (
          <div className="row">
            {hits.map((h) => (
              <Link key={h.id} className={`badge ${h.id === patientId ? 'good' : ''}`} href={`/results/new?q=${encodeURIComponent(q)}&patientId=${h.id}`}>
                {h.fullNameEn} · {h.dateOfBirth} · {h.mrn ?? 'no MRN'}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
      {chosen ? (
        <div className="card">
          <ActionForm action={createReport} submit="Save (waits for doctor release)">
            <h2>2. Result for {chosen.fullNameEn}</h2>
            <input type="hidden" name="patientId" value={chosen.id} />
            <div className="row">
              <label>Report title<input name="title" required minLength={2} placeholder="Lipid profile" /></label>
              <label>Ordered by<input name="orderedBy" placeholder="Dr. …" /></label>
            </div>
            <table>
              <thead><tr><th>Code (LOINC)</th><th>Test</th><th>Value</th><th>Unit</th><th>Low</th><th>High</th></tr></thead>
              <tbody>
                {Array.from({ length: 6 }, (_, i) => (
                  <tr key={i}>
                    <td><input name={`code${i}`} size={8} /></td>
                    <td><input name={`name${i}`} /></td>
                    <td><input name={`value${i}`} size={6} /></td>
                    <td><input name={`unit${i}`} size={6} /></td>
                    <td><input name={`low${i}`} size={5} inputMode="decimal" /></td>
                    <td><input name={`high${i}`} size={5} inputMode="decimal" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ActionForm>
        </div>
      ) : null}
    </>
  );
}
