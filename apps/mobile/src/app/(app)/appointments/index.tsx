import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AppointmentCard } from '@/components/AppointmentCard';
import { Empty, ErrorView, Loading, Screen, Segmented } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function AppointmentsScreen() {
  const { t } = useI18n();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const list = useQuery({ queryKey: keys.appointments, queryFn: api.appointments });
  const now = Date.now();
  const rows = (list.data ?? []).filter((a) =>
    tab === 'upcoming' ? a.status === 'BOOKED' && new Date(a.endsAt).getTime() > now : a.status !== 'HELD' && !(a.status === 'BOOKED' && new Date(a.endsAt).getTime() > now),
  );
  if (tab === 'upcoming') rows.sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  return (
    <Screen back title={t.appointments}>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'upcoming', label: t.upcoming }, { value: 'past', label: t.past }]} />
      {list.isLoading ? <Loading /> : null}
      <ErrorView error={list.error} onRetry={() => void list.refetch()} />
      {list.isSuccess && rows.length === 0 ? <Empty text={t.noUpcoming} /> : null}
      {rows.map((a) => <AppointmentCard key={a.id} a={a} />)}
    </Screen>
  );
}
