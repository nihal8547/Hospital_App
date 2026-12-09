import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Bell, CalendarPlus, FlaskConical, Pill, Users } from 'lucide-react-native';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppointmentCard } from '@/components/AppointmentCard';
import { DoseRow } from '@/components/DoseRow';
import { PatientPills } from '@/components/PatientPills';
import { Sparkline } from '@/components/Sparkline';
import { Badge, Button, Card, ErrorView, Loading, Row, Section, T, colors, flagTone } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

function greeting(t: ReturnType<typeof useI18n>['t']) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', hour: '2-digit', hour12: false }).format(new Date()));
  return h < 12 ? t.goodMorning : h < 17 ? t.goodAfternoon : t.goodEvening;
}

export default function HomeScreen() {
  const { t, name, rtl } = useI18n();
  const { selected } = usePatient();
  const pid = selected!.id;
  // One request fills the whole screen.
  const home = useQuery({ queryKey: keys.home(pid), queryFn: () => api.home(pid) });
  const h = home.data;
  const taken = h?.doses.filter((d) => d.taken).length ?? 0;

  const actions = [
    { label: t.bookVisit, Icon: CalendarPlus, go: () => router.push('/book') },
    { label: t.labs, Icon: FlaskConical, go: () => router.push('/results') },
    { label: t.medicines, Icon: Pill, go: () => router.push('/medicines') },
    { label: t.family, Icon: Users, go: () => router.push('/family') },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: 20, gap: 20, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={() => void home.refetch()} tintColor={colors.primary} />}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T color={colors.muted} animate>{greeting(t)}</T>
            <T weight="bold" size={24} animate={60}>{name(selected!).split(' ')[0]}</T>
          </View>
          <Pressable onPress={() => router.push('/notifications')} accessibilityRole="button" accessibilityLabel={t.notifications} hitSlop={8}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
            <Bell size={20} color={colors.text} strokeWidth={1.8} />
            {h && h.unreadNotifications > 0 ? (
              <View style={{ position: 'absolute', top: 6, [rtl ? 'left' : 'right']: 6, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: colors.maroon, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
                <T size={10} weight="bold" color="#fff" center>{String(Math.min(h.unreadNotifications, 9))}</T>
              </View>
            ) : null}
          </Pressable>
        </Row>
        <PatientPills />

        {home.isLoading ? <Loading /> : null}
        <ErrorView error={home.error} onRetry={() => void home.refetch()} />

        {h ? (
          <>
            <Section title={t.nextAppointment} action={t.seeAll} onAction={() => router.push('/appointments')}>
              {h.nextAppointment ? (
                <AppointmentCard a={h.nextAppointment} highlight />
              ) : (
                <Card>
                  <T color={colors.muted}>{t.noUpcoming}</T>
                  <Button label={t.bookVisit} variant="secondary" onPress={() => router.push('/book')} />
                </Card>
              )}
            </Section>

            <Section title={t.todaysDoses} action={h.doses.length ? `${taken}/${h.doses.length}` : undefined}>
              <Card style={{ paddingVertical: 8 }}>
                {h.doses.length === 0 ? <T color={colors.muted}>{t.noDoses}</T> : h.doses.map((d) => <DoseRow key={`${d.prescriptionId}${d.scheduledFor}`} dose={d} patientId={pid} />)}
              </Card>
            </Section>

            {h.latestLab ? (
              <Section title={t.latestLab}>
                <Card onPress={() => router.push({ pathname: '/trend/[code]', params: { code: h.latestLab!.observation.code, name: h.latestLab!.observation.name } })}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T size={13} color={colors.muted}>{h.latestLab.title}</T>
                      <T weight="semibold">{h.latestLab.observation.name}</T>
                      <Row gap={6}>
                        <T weight="bold" size={26} animate>{h.latestLab.observation.value}</T>
                        <T color={colors.muted}>{h.latestLab.observation.unit ?? ''}</T>
                      </Row>
                      {h.latestLab.observation.flag ? <Badge label={t[`flag_${h.latestLab.observation.flag}`]} tone={flagTone(h.latestLab.observation.flag)} /> : null}
                    </View>
                    <Sparkline values={h.latestLab.trend} />
                  </Row>
                </Card>
              </Section>
            ) : null}

            <Section title={t.quickActions}>
              <Row gap={10}>
                {actions.map(({ label, Icon, go }) => (
                  <Pressable key={label} onPress={go} accessibilityRole="button" style={{ flex: 1, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingVertical: 14, alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon size={20} color={colors.primary} strokeWidth={1.8} />
                    </View>
                    <T size={12} weight="medium" center lines={2}>{label}</T>
                  </Pressable>
                ))}
              </Row>
            </Section>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
