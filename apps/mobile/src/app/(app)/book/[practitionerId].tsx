import { useMutation, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { PatientSwitcher } from '@/components/PatientSwitcher';
import { Chip, ErrorText, Loading, Muted, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { formatTime, language, t } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

/** The next 7 calendar days in Qatar time, as YYYY-MM-DD. */
function nextDays(): string[] {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar' });
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.now() + i * 86_400_000)));
}

function dayLabel(date: string): string {
  return new Intl.DateTimeFormat(language === 'ar' ? 'ar-QA' : 'en-QA', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );
}

export default function PickTimeScreen() {
  const { practitionerId, name } = useLocalSearchParams<{ practitionerId: string; name?: string }>();
  const days = useMemo(nextDays, []);
  const [date, setDate] = useState(days[0]!);
  const { selected } = usePatient();
  const slots = useQuery({ queryKey: ['slots', practitionerId, date], queryFn: () => api.slots(practitionerId, date) });

  const hold = useMutation({
    mutationFn: (slotId: string) => api.hold(slotId, selected!.id),
    onSuccess: (appt) => router.push({ pathname: '/book/confirm', params: { appointmentId: appt.id } }),
    onError: () => void slots.refetch(),
  });

  return (
    <Screen>
      {name ? <Title>{name}</Title> : null}
      <PatientSwitcher />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {days.map((d) => (
          <Chip key={d} label={dayLabel(d)} selected={d === date} onPress={() => setDate(d)} />
        ))}
      </ScrollView>
      {slots.isLoading ? <Loading /> : null}
      {slots.data?.length === 0 ? <Muted>{t.noSlots}</Muted> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {slots.data?.map((s) => (
          <Chip key={s.id} label={formatTime(s.startsAt)} selected={hold.isPending && hold.variables === s.id} onPress={() => hold.mutate(s.id)} />
        ))}
      </View>
      <ErrorText error={hold.error ?? slots.error} />
    </Screen>
  );
}
