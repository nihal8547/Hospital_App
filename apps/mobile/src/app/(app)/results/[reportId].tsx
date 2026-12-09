import type { ObservationDto } from '@hospital/shared';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Card, colors, ErrorText, Loading, Muted, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, t } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

const flagColor = (flag: ObservationDto['flag']) =>
  flag === 'HIGH' || flag === 'LOW' ? colors.warn : flag === 'CRITICAL' ? colors.danger : colors.good;

function Trend({ patientId, code }: { patientId: string; code: string }) {
  const trend = useQuery({ queryKey: ['trend', patientId, code], queryFn: () => api.trend(patientId, code) });
  const points = (trend.data ?? []).map((p) => ({ ...p, n: Number(p.value) })).filter((p) => Number.isFinite(p.n));
  if (trend.isLoading) return <Loading />;
  if (points.length < 2) return null;
  const max = Math.max(...points.map((p) => p.n));
  return (
    <View style={{ gap: 6, marginTop: 8 }}>
      <Muted>{t.history}</Muted>
      {points.map((p) => (
        <View key={p.reportId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ width: 96, color: colors.muted, fontSize: 12 }}>{formatDate(p.issuedAt)}</Text>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: flagColor(p.flag), width: `${Math.max(8, (p.n / max) * 60)}%` }} />
          <Text style={{ fontSize: 12 }}>{p.value}</Text>
        </View>
      ))}
    </View>
  );
}

export default function ReportScreen() {
  const { reportId } = useLocalSearchParams<{ reportId: string }>();
  const { selected } = usePatient();
  const [openCode, setOpenCode] = useState<string | null>(null);
  const report = useQuery({
    queryKey: ['report', selected?.id, reportId],
    queryFn: () => api.report(selected!.id, reportId),
    enabled: !!selected,
  });
  if (report.isLoading || !selected) return <Loading />;
  if (!report.data) return <ErrorText error={report.error} />;

  return (
    <Screen>
      <Title>{report.data.title}</Title>
      <Muted>{formatDate(report.data.issuedAt)}</Muted>
      {report.data.observations.map((o) => (
        <Card key={o.id} onPress={() => setOpenCode(openCode === o.code ? null : o.code)}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontWeight: '600' }}>{o.name}</Text>
            <Text style={{ fontWeight: '600', color: flagColor(o.flag) }}>
              {o.value} {o.unit ?? ''}
            </Text>
          </View>
          {o.referenceLow !== null || o.referenceHigh !== null ? (
            <Muted>
              {t.normalRange}: {o.referenceLow ?? ''} – {o.referenceHigh ?? ''} {o.unit ?? ''}
            </Muted>
          ) : null}
          {openCode === o.code ? <Trend patientId={selected.id} code={o.code} /> : null}
        </Card>
      ))}
    </Screen>
  );
}
