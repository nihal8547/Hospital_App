import { ActionForm } from '@/components/forms';
import { qatarToday, staffApi } from '@/lib/api';
import { generateSlots } from '../../actions';

interface Doctor { id: string; nameEn: string; specialty: string; branch: string; feeQar: number; slotMinutes: number; active: boolean }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default async function DoctorsPage() {
  const rows = await staffApi<Doctor[]>('/staff/practitioners');
  const today = qatarToday();
  const inTwoWeeks = new Date(Date.parse(today) + 13 * 86_400_000).toISOString().slice(0, 10);
  return (
    <>
      <div>
        <h1 className="fade">Doctors &amp; slots</h1>
        <p className="muted fade" style={{ margin: 0 }}>Open bookable times. Existing slots are kept; nothing is double-created.</p>
      </div>
      <div className="grid2">
        {rows.map((d) => (
          <div className="card stack" key={d.id}>
            <div>
              <h2>{d.nameEn}</h2>
              <div className="muted">{d.specialty} · {d.branch} · QAR {d.feeQar} · {d.slotMinutes} min slots</div>
            </div>
            <ActionForm action={generateSlots.bind(null, d.id)} submit="Open slots">
              <div className="row">
                <label>From<input type="date" name="from" defaultValue={today} required /></label>
                <label>To<input type="date" name="to" defaultValue={inTwoWeeks} required /></label>
              </div>
              <div className="row">
                <label>Start<input type="time" name="startTime" defaultValue="09:00" required /></label>
                <label>End<input type="time" name="endTime" defaultValue="13:00" required /></label>
              </div>
              <div className="row">
                {DAYS.map((day, i) => (
                  <label key={day} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <input type="checkbox" name="weekdays" value={i} defaultChecked={i !== 5} />
                    {day}
                  </label>
                ))}
              </div>
            </ActionForm>
          </div>
        ))}
      </div>
    </>
  );
}
