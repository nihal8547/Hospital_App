import { ActionButton } from '@/components/forms';
import { fmtDateTime, staffApi } from '@/lib/api';
import { decideRefill } from '../../actions';

interface Refill { id: string; createdAt: string; drugName: string; dose: string; prescribedBy: string; patient: { id: string; fullNameEn: string } }

export default async function RefillsPage() {
  const rows = await staffApi<Refill[]>('/staff/refills');
  return (
    <>
      <h1 className="fade">Refill requests</h1>
      <div className="card">
        {rows.length === 0 ? (
          <p className="muted">No refill requests waiting.</p>
        ) : (
          <table>
            <thead><tr><th>Requested</th><th>Patient</th><th>Medicine</th><th>Prescriber</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{fmtDateTime(r.createdAt)}</td>
                  <td>{r.patient.fullNameEn}</td>
                  <td><strong>{r.drugName}</strong><div className="muted">{r.dose}</div></td>
                  <td>{r.prescribedBy}</td>
                  <td>
                    <div className="row">
                      <ActionButton label="Approve" action={decideRefill.bind(null, r.id, 'approve')} />
                      <ActionButton label="Reject" tone="danger" action={decideRefill.bind(null, r.id, 'reject')} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
