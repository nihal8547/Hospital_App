import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ObservationRow } from '@/components/ObservationRow';
import { Button, Card, Divider, ErrorView, Loading, Screen, T, colors } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

export default function ReportScreen() {
  const { patientId, reportId } = useLocalSearchParams<{ patientId: string; reportId: string }>();
  const { t, fmt } = useI18n();
  const { selected, select } = usePatient();
  const [pdfNote, setPdfNote] = useState(false);
  // Opened from a link for another family member: switch to them.
  useEffect(() => {
    if (selected && selected.id !== patientId) select(patientId);
  }, [patientId, selected, select]);
  const report = useQuery({ queryKey: keys.report(patientId, reportId), queryFn: () => api.report(patientId, reportId) });
  const r = report.data;
  if (report.isLoading) return <Screen back><Loading /></Screen>;
  if (!r) return <Screen back><ErrorView error={report.error} /></Screen>;
  return (
    <Screen back title={r.title}>
      <T color={colors.muted} animate>
        {fmt.date(r.issuedAt)}
        {r.orderedBy ? ` · ${t.orderedBy} ${r.orderedBy}` : ''}
      </T>
      <Card>
        {r.observations.map((o, i) => (
          <View key={o.id}>
            {i > 0 ? <Divider /> : null}
            <ObservationRow o={o} onPress={() => router.push({ pathname: '/trend/[code]', params: { code: o.code, name: o.name } })} />
          </View>
        ))}
      </Card>
      {r.doctorNote ? (
        <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
          <T weight="semibold" color={colors.primary}>{t.doctorNote}</T>
          <T animate>{r.doctorNote}</T>
          {r.releasedBy ? <T size={13} color={colors.muted}>{r.releasedBy}</T> : null}
        </Card>
      ) : null}
      <Button label={t.downloadPdf} variant="ghost" onPress={() => setPdfNote(true)} />
      {pdfNote ? <T size={13} color={colors.muted} center animate>{t.pdfSoon}</T> : null}
    </Screen>
  );
}
