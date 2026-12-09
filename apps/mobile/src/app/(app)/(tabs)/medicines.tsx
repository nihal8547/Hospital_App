import type { PrescriptionDto } from '@hospital/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pill } from 'lucide-react-native';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { DoseRow } from '@/components/DoseRow';
import { PatientPills } from '@/components/PatientPills';
import { Badge, Button, Card, Empty, ErrorView, Loading, Row, Section, T, colors } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

function Ring({ done, total }: { done: number; total: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const frac = total ? done / total : 0;
  return (
    <Svg width={84} height={84} style={{ transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={42} cy={42} r={r} stroke={colors.primarySoft} strokeWidth={8} fill="none" />
      <Circle cx={42} cy={42} r={r} stroke={colors.primary} strokeWidth={8} fill="none" strokeDasharray={`${c * frac} ${c}`} strokeLinecap="round" />
    </Svg>
  );
}

function RxCard({ rx, pid }: { rx: PrescriptionDto; pid: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const refill = useMutation({
    mutationFn: () => api.refill(pid, rx.id),
    onSuccess: () => {
      qc.setQueryData<PrescriptionDto[]>(keys.prescriptions(pid), (l) => l?.map((p) => (p.id === rx.id ? { ...p, refillStatus: 'REQUESTED' } : p)));
    },
  });
  const lowSupply = rx.daysLeft !== null && rx.daysLeft <= 14;
  return (
    <Card>
      <Row gap={12}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Pill size={20} color={colors.primary} strokeWidth={1.8} />
        </View>
        <View style={{ flex: 1 }}>
          <T weight="semibold">{rx.drugName}</T>
          <T size={13} color={colors.muted}>{rx.dose} · {rx.frequency}</T>
          {rx.doseTimes.length ? <T size={13} color={colors.muted}>{rx.doseTimes.join(' · ')}</T> : null}
        </View>
        {rx.active && rx.daysLeft !== null ? <Badge label={`${rx.daysLeft} ${t.daysLeft}`} tone={lowSupply ? 'warn' : 'neutral'} /> : null}
      </Row>
      {rx.instructions ? <T size={13} color={colors.muted}>{rx.instructions}</T> : null}
      <T size={12} color={colors.muted}>{rx.prescribedBy}</T>
      {rx.active ? (
        rx.refillStatus === 'REQUESTED' ? (
          <Badge label={t.refillRequested} tone="good" />
        ) : rx.refillsLeft > 0 || lowSupply ? (
          <View style={{ marginTop: 6 }}>
            <Button label={t.refill} variant="secondary" onPress={() => refill.mutate()} loading={refill.isPending} />
          </View>
        ) : null
      ) : null}
      <ErrorView error={refill.error} />
    </Card>
  );
}

export default function MedicinesScreen() {
  const { t } = useI18n();
  const { selected } = usePatient();
  const pid = selected!.id;
  const doses = useQuery({ queryKey: keys.doses(pid), queryFn: () => api.doses(pid) });
  const rx = useQuery({ queryKey: keys.prescriptions(pid), queryFn: () => api.prescriptions(pid) });
  const taken = doses.data?.filter((d) => d.taken).length ?? 0;
  const total = doses.data?.length ?? 0;
  const active = rx.data?.filter((p) => p.active) ?? [];
  const past = rx.data?.filter((p) => !p.active) ?? [];
  const refreshing = doses.isRefetching || rx.isRefetching;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void Promise.all([doses.refetch(), rx.refetch()])} tintColor={colors.primary} />}
      >
        <T weight="semibold" size={22} animate>{t.medicines}</T>
        <PatientPills />
        {doses.isLoading || rx.isLoading ? <Loading /> : null}
        <ErrorView error={doses.error ?? rx.error} />

        {doses.data ? (
          <Card>
            <Row gap={16}>
              <View style={{ alignItems: 'center', justifyContent: 'center' }}>
                <Ring done={taken} total={total} />
                <View style={{ position: 'absolute' }}>
                  <T weight="bold" size={18} center animate>{`${taken}/${total}`}</T>
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <T weight="semibold" size={16}>{t.todaysDoses}</T>
                <T color={colors.muted}>{`${taken} ${t.dosesTaken}`}</T>
              </View>
            </Row>
            {doses.data.length === 0 ? <T color={colors.muted}>{t.noDoses}</T> : doses.data.map((d) => <DoseRow key={`${d.prescriptionId}${d.scheduledFor}`} dose={d} patientId={pid} />)}
          </Card>
        ) : null}

        {rx.data ? (
          <Section title={t.activePrescriptions}>
            {active.length === 0 ? <Empty text={t.noMedicines} /> : active.map((p) => <RxCard key={p.id} rx={p} pid={pid} />)}
          </Section>
        ) : null}
        {past.length ? (
          <Section title={t.pastPrescriptions}>
            {past.map((p) => <RxCard key={p.id} rx={p} pid={pid} />)}
          </Section>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
