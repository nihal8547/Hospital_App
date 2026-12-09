import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { Text } from 'react-native';
import { PatientSwitcher } from '@/components/PatientSwitcher';
import { Button, Card, ErrorText, Loading, Muted, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime, t } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

export default function HomeScreen() {
  const { patients, isLoading } = usePatient();
  const { signOut } = useAuth();
  const queryClient = useQueryClient();
  const appointments = useQuery({ queryKey: ['appointments'], queryFn: api.appointments });
  const cancel = useMutation({
    mutationFn: api.cancel,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['appointments'] }),
  });

  if (isLoading) return <Loading />;
  if (patients.length === 0) return <Redirect href="/profile-new" />;

  const now = Date.now();
  const upcoming = (appointments.data ?? [])
    .filter((a) => a.status === 'BOOKED' && new Date(a.startsAt).getTime() > now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  return (
    <Screen>
      <PatientSwitcher />
      <Title>{t.upcoming}</Title>
      {appointments.isLoading ? <Loading /> : null}
      {upcoming.length === 0 && !appointments.isLoading ? <Muted>{t.noUpcoming}</Muted> : null}
      {upcoming.map((a) => (
        <Card key={a.id}>
          <Text style={{ fontWeight: '600' }}>{a.practitioner.nameEn}</Text>
          <Muted>
            {a.practitioner.specialty} · {a.branch.nameEn}
          </Muted>
          <Text>{formatDateTime(a.startsAt)}</Text>
          <Button label={t.cancel} variant="danger" loading={cancel.isPending && cancel.variables === a.id} onPress={() => cancel.mutate(a.id)} />
        </Card>
      ))}
      <ErrorText error={cancel.error ?? appointments.error} />
      <Button label={t.bookVisit} onPress={() => router.push('/book')} />
      <Button label={t.logout} variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}
