import type { ObservationDto, ReportSummaryDto } from '@hospital/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ChevronRight, FileText, TriangleAlert } from 'lucide-react-native';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ObservationRow } from '@/components/ObservationRow';
import { PatientPills } from '@/components/PatientPills';
import { Badge, Card, Divider, Empty, ErrorView, Loading, Row, Segmented, T, colors, flagTone } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

type Tab = 'recent' | 'tests' | 'reports';

function ReportCard({ r, pid }: { r: ReportSummaryDto; pid: string }) {
  const { t, fmt } = useI18n();
  return (
    <Card onPress={() => router.push({ pathname: '/results/[patientId]/[reportId]', params: { patientId: pid, reportId: r.id } })}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T weight="semibold">{r.title}</T>
          <T size={13} color={colors.muted}>{fmt.date(r.issuedAt)}{r.orderedBy ? ` · ${r.orderedBy}` : ''}</T>
        </View>
        {r.abnormalCount > 0 ? <Badge label={`${r.abnormalCount} ${t.flag_HIGH.toLowerCase()}`} tone="warn" /> : <Badge label={t.flag_NORMAL} tone="good" />}
      </Row>
      {r.observations.slice(0, 3).map((o) => (
        <View key={o.id}>
          <Divider />
          <ObservationRow o={o} />
        </View>
      ))}
    </Card>
  );
}

export default function LabsScreen() {
  const { t, fmt } = useI18n();
  const { selected } = usePatient();
  const pid = selected!.id;
  const [tab, setTab] = useState<Tab>('recent');
  const reports = useQuery({ queryKey: keys.reports(pid), queryFn: () => api.reports(pid) });
  const list = reports.data ?? [];

  // Latest value of each test, for the "By test" tab. Reports come newest first.
  const latest = new Map<string, { o: ObservationDto; at: string }>();
  for (const r of list) for (const o of r.observations) if (!latest.has(o.code)) latest.set(o.code, { o, at: r.issuedAt });
  const recentAbnormal = list.slice(0, 3).some((r) => r.abnormalCount > 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={reports.isRefetching} onRefresh={() => void reports.refetch()} tintColor={colors.primary} />}
      >
        <T weight="semibold" size={22} animate>{t.labResults}</T>
        <PatientPills />
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'recent', label: t.recent }, { value: 'tests', label: t.byTest }, { value: 'reports', label: t.reports }]} />
        {reports.isLoading ? <Loading /> : null}
        <ErrorView error={reports.error} onRetry={() => void reports.refetch()} />
        {reports.isSuccess && list.length === 0 ? <Empty text={t.noResults} /> : null}

        {tab === 'recent' ? (
          <>
            {recentAbnormal ? (
              <Card style={{ backgroundColor: colors.warnSoft, borderColor: colors.warnSoft }}>
                <Row gap={10}>
                  <TriangleAlert size={18} color={colors.warn} strokeWidth={1.8} />
                  <T size={14} color={colors.warn} style={{ flex: 1 }} animate>{t.abnormalBanner}</T>
                </Row>
              </Card>
            ) : null}
            {list.slice(0, 5).map((r) => <ReportCard key={r.id} r={r} pid={pid} />)}
          </>
        ) : null}

        {tab === 'tests'
          ? [...latest.values()].map(({ o, at }) => (
              <Card key={o.code} onPress={() => router.push({ pathname: '/trend/[code]', params: { code: o.code, name: o.name } })}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <T weight="semibold">{o.name}</T>
                    <T size={13} color={colors.muted}>{fmt.date(at)}</T>
                  </View>
                  <Row gap={6}>
                    <T weight="bold" size={16}>{o.value}</T>
                    <T size={13} color={colors.muted}>{o.unit ?? ''}</T>
                    {o.flag ? <Badge label={t[`flag_${o.flag}`]} tone={flagTone(o.flag)} /> : null}
                    <ChevronRight size={18} color={colors.muted} />
                  </Row>
                </Row>
              </Card>
            ))
          : null}

        {tab === 'reports'
          ? list.map((r) => (
              <Card key={r.id} onPress={() => router.push({ pathname: '/results/[patientId]/[reportId]', params: { patientId: pid, reportId: r.id } })}>
                <Row gap={12}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                    <FileText size={20} color={colors.primary} strokeWidth={1.8} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T weight="semibold">{r.title}</T>
                    <T size={13} color={colors.muted}>{fmt.date(r.issuedAt)} · {r.observations.length}</T>
                  </View>
                  <ChevronRight size={18} color={colors.muted} />
                </Row>
              </Card>
            ))
          : null}
      </ScrollView>
    </SafeAreaView>
  );
}
