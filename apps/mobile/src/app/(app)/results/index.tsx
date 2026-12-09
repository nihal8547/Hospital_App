import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Text } from 'react-native';
import { PatientSwitcher } from '@/components/PatientSwitcher';
import { Card, ErrorText, Loading, Muted, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, t } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

export default function ResultsScreen() {
  const { selected } = usePatient();
  const reports = useQuery({
    queryKey: ['reports', selected?.id],
    queryFn: () => api.reports(selected!.id),
    enabled: !!selected,
  });
  return (
    <Screen>
      <PatientSwitcher />
      {reports.isLoading ? <Loading /> : null}
      {reports.data?.length === 0 ? <Muted>{t.noResults}</Muted> : null}
      {reports.data?.map((r) => (
        <Card key={r.id} onPress={() => router.push({ pathname: '/results/[reportId]', params: { reportId: r.id } })}>
          <Text style={{ fontWeight: '600', textAlign: 'left' }}>{r.title}</Text>
          <Muted>{formatDate(r.issuedAt)}</Muted>
        </Card>
      ))}
      <ErrorText error={reports.error} />
    </Screen>
  );
}
