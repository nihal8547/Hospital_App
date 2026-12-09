import { staffApi } from '@/lib/api';

interface PatientHit { id: string; fullNameEn: string; fullNameAr: string | null; dateOfBirth: string; gender: string; mrn: string | null; qid: string | null }

export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const rows = q.trim().length >= 2 ? await staffApi<PatientHit[]>(`/staff/patients?q=${encodeURIComponent(q)}`) : null;
  return (
    <>
      <div className="head">
        <h1 className="fade">Patients</h1>
        <form className="row">
          <input name="q" defaultValue={q} placeholder="Name, QID, MRN or phone" style={{ minWidth: 300 }} autoFocus />
          <button className="btn">Search</button>
        </form>
      </div>
      <div className="card">
        {rows === null ? (
          <p className="muted">Type at least 2 characters. Every search is recorded in the audit log.</p>
        ) : rows.length === 0 ? (
          <p className="muted">No patient found.</p>
        ) : (
          <table>
            <thead><tr><th>Name</th><th>Date of birth</th><th>Gender</th><th>MRN</th><th>QID</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>{p.fullNameEn}{p.fullNameAr ? <div className="muted" dir="rtl">{p.fullNameAr}</div> : null}</td>
                  <td>{p.dateOfBirth}</td>
                  <td>{p.gender.toLowerCase()}</td>
                  <td>{p.mrn ?? '-'}</td>
                  <td>{p.qid ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
