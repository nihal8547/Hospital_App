import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { TrendChart } from '@/components/Sparkline';
import { Badge, Button, Card, Divider, Empty, ErrorView, Loading, Row, Screen, Section, T, colors, flagTone } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

export default function TrendScreen() {
  const { code, name: testName } = useLocalSearchParams<{ code: string; name?: string }>();
  const { t, fmt } = useI18n();
  const { selected } = usePatient();
  const pid = selected!.id;
  const { width } = useWindowDimensions();
  const [pdfNote, setPdfNote] = useState(false);
  const trend = useQuery({ queryKey: keys.trend(pid, code), queryFn: () => api.trend(pid, code) });
  const pts = (trend.data ?? []).filter((p) => Number.isFinite(Number(p.value)));
  const last = pts[pts.length - 1];
  const note = [...pts].reverse().find((p) => p.doctorNote);

  return (
    <Screen back title={testName ?? code}>
      {trend.isLoading ? <Loading /> : null}
      <ErrorView error={trend.error} />
      {trend.isSuccess && pts.length === 0 ? <Empty text={t.noResults} /> : null}
      {last ? (
        <>
          <View style={{ gap: 2 }}>
            <Row gap={8}>
              <T weight="bold" size={36} animate>{last.value}</T>
              <T color={colors.muted} size={16}>{last.unit ?? ''}</T>
              {last.flag ? <Badge label={t[`flag_${last.flag}`]} tone={flagTone(last.flag)} /> : null}
            </Row>
            <T color={colors.muted} animate={80}>
              {fmt.date(last.issuedAt)}
              {last.referenceLow !== null && last.referenceHigh !== null ? ` · ${t.normalRange} ${last.referenceLow}–${last.referenceHigh}` : ''}
            </T>
          </View>
          <Card style={{ paddingHorizontal: 0, alignItems: 'center' }}>
            <TrendChart
              width={width - 42}
              points={pts.map((p) => Number(p.value))}
              low={last.referenceLow}
              high={last.referenceHigh}
              labels={pts.map((p) => new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'Asia/Qatar' }).format(new Date(p.issuedAt)))}
            />
          </Card>
          {note ? (
            <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
              <T weight="semibold" color={colors.primary}>{t.doctorNote}</T>
              <T animate>{note.doctorNote}</T>
              {note.releasedBy ? <T size={13} color={colors.muted}>{note.releasedBy}</T> : null}
            </Card>
          ) : null}
          <Section title={t.trend}>
            <Card>
              {[...pts].reverse().map((p, i) => (
                <View key={p.reportId}>
                  {i > 0 ? <Divider /> : null}
                  <Row style={{ justifyContent: 'space-between', paddingVertical: 8 }}>
                    <T color={colors.muted}>{fmt.date(p.issuedAt)}</T>
                    <Row gap={8}>
                      <T weight="semibold">{p.value} {p.unit ?? ''}</T>
                      {p.flag ? <Badge label={t[`flag_${p.flag}`]} tone={flagTone(p.flag)} /> : null}
                    </Row>
                  </Row>
                </View>
              ))}
            </Card>
          </Section>
          <Button label={t.downloadPdf} variant="ghost" onPress={() => setPdfNote(true)} />
          {pdfNote ? <T size={13} color={colors.muted} center animate>{t.pdfSoon}</T> : null}
        </>
      ) : null}
    </Screen>
  );
}
