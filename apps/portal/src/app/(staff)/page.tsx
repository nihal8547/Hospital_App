import type { StaffAppointmentDto } from '@hospital/shared';
import { ActionButton } from '@/components/forms';
import { fmtTime, qatarToday, staffApi } from '@/lib/api';
import { appointmentAction } from '../actions';

const TONE: Record<string, string> = { BOOKED: 'good', COMPLETED: '', CANCELLED: 'bad', NO_SHOW: 'bad', HELD: 'warn' };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: d } = await searchParams;
  const date = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : qatarToday();
  const rows = await staffApi<StaffAppointmentDto[]>(`/staff/appointments?date=${date}`);
  const booked = rows.filter((r) => r.status === 'BOOKED').length;
  return (
    <>
      <div className="head">
        <div>
          <h1 className="fade">Schedule</h1>
          <p className="muted fade" style={{ margin: 0 }}>{booked} booked · {rows.filter((r) => r.checkedInAt).length} checked in</p>
        </div>
        <form className="row">
          <input type="date" name="date" defaultValue={date} />
          <button className="btn ghost">Show</button>
        </form>
      </div>
      <div className="card">
        {rows.length === 0 ? (
          <p className="muted">No appointments on this day.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Time</th><th>Patient</th><th>Doctor</th><th>Visit</th><th>Payment</th><th>Status</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td><strong>{fmtTime(a.startsAt)}</strong></td>
                  <td>
                    {a.patient.fullNameEn}
                    <div className="muted">{a.patient.mrn ?? 'no MRN'}{a.reason ? ` · ${a.reason}` : ''}</div>
                  </td>
                  <td>{a.practitioner.nameEn}<div className="muted">{a.branch.nameEn}</div></td>
                  <td>{a.visitType === 'VIDEO' ? 'Video' : 'In clinic'}<div className="muted">{a.bookingRef}</div></td>
                  <td>{a.amountQar ? `QAR ${a.amountQar}` : '-'}<div className="muted">{a.paymentStatus.toLowerCase().replace('_', ' ')}</div></td>
                  <td><span className={`badge ${TONE[a.status] ?? ''}`}>{a.checkedInAt && a.status === 'BOOKED' ? 'Checked in' : a.status.replace('_', ' ').toLowerCase()}</span></td>
                  <td>
                    {a.status === 'BOOKED' ? (
                      <div className="row">
                        {!a.checkedInAt ? <ActionButton label="Check in" action={appointmentAction.bind(null, a.id, 'check-in')} /> : null}
                        <ActionButton label="Complete" tone="ghost" action={appointmentAction.bind(null, a.id, 'complete')} />
                        <ActionButton label="No-show" tone="danger" action={appointmentAction.bind(null, a.id, 'no-show')} />
                      </div>
                    ) : null}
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
