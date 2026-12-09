import { useQuery } from '@tanstack/react-query';
import { Text } from 'react-native';
import { PatientSwitcher } from '@/components/PatientSwitcher';
import { Card, colors, ErrorText, Loading, Muted, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, t } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

export default function MedicinesScreen() {
  const { selected } = usePatient();
  const rx = useQuery({
    queryKey: ['prescriptions', selected?.id],
    queryFn: () => api.prescriptions(selected!.id),
    enabled: !!selected,
  });
  return (
    <Screen>
      <PatientSwitcher />
      {rx.isLoading ? <Loading /> : null}
      {rx.data?.length === 0 ? <Muted>{t.noMedicines}</Muted> : null}
      {rx.data?.map((p) => (
        <Card key={p.id}>
          <Text style={{ fontWeight: '600', textAlign: 'left' }}>{p.drugName}</Text>
          <Text style={{ textAlign: 'left' }}>
            {p.dose} · {p.frequency}
          </Text>
          {p.instructions ? <Muted>{p.instructions}</Muted> : null}
          <Muted>
            {p.prescribedBy} · {formatDate(p.prescribedAt)}
          </Muted>
          <Text style={{ color: p.active ? colors.good : colors.muted, textAlign: 'left' }}>{p.active ? t.active : t.past}</Text>
        </Card>
      ))}
      <ErrorText error={rx.error} />
    </Screen>
  );
}
