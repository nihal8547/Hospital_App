import type { NotificationDto, NotificationKind } from '@hospital/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { Bell, CalendarDays, CreditCard, FlaskConical, Pill } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Card, Chip, Empty, ErrorView, Loading, Row, Screen, Section, T, colors } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { isToday } from '@/lib/dates';
import { useI18n } from '@/lib/i18n';

const ICONS: Record<NotificationKind, typeof Bell> = { APPOINTMENT: CalendarDays, RESULT: FlaskConical, MEDICINE: Pill, PAYMENT: CreditCard };

/** Only follow links inside the app. */
function safeLink(link: string | null): Href | null {
  return link && /^\/[a-z0-9/_-]*$/i.test(link) ? (link as Href) : null;
}

export default function NotificationsScreen() {
  const { t, fmt, rtl } = useI18n();
  const qc = useQueryClient();
  const [kind, setKind] = useState<NotificationKind | 'ALL'>('ALL');
  const list = useQuery({ queryKey: keys.notifications, queryFn: api.notifications, staleTime: 0 });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.me });
    void qc.invalidateQueries({ queryKey: ['home'] });
  };
  const readAll = useMutation({
    mutationFn: api.readAll,
    onSuccess: () => {
      qc.setQueryData<NotificationDto[]>(keys.notifications, (l) => l?.map((n) => ({ ...n, read: true })));
      refresh();
    },
  });
  const read = useMutation({
    mutationFn: (id: string) => api.read(id),
    onSuccess: (_v, id) => {
      qc.setQueryData<NotificationDto[]>(keys.notifications, (l) => l?.map((n) => (n.id === id ? { ...n, read: true } : n)));
      refresh();
    },
  });

  const rows = (list.data ?? []).filter((n) => kind === 'ALL' || n.kind === kind);
  const today = rows.filter((n) => isToday(n.createdAt));
  const earlier = rows.filter((n) => !isToday(n.createdAt));
  const open = (n: NotificationDto) => {
    if (!n.read) read.mutate(n.id);
    const href = safeLink(n.link);
    if (href) router.push(href);
  };

  const item = (n: NotificationDto) => {
    const Icon = ICONS[n.kind];
    return (
      <Card key={n.id} onPress={() => open(n)} style={!n.read ? { borderColor: colors.primary } : undefined}>
        <Row gap={12} style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon size={18} color={colors.primary} strokeWidth={1.8} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T weight={n.read ? 'medium' : 'bold'} style={{ flex: 1 }}>{n.title}</T>
              {!n.read ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} /> : null}
            </Row>
            <T size={14} color={colors.muted}>{n.body}</T>
            <T size={12} color={colors.muted}>{isToday(n.createdAt) ? fmt.time(n.createdAt) : fmt.date(n.createdAt)}</T>
          </View>
        </Row>
      </Card>
    );
  };

  return (
    <Screen
      back
      title={t.notifications}
      right={
        <Pressable onPress={() => readAll.mutate()} disabled={readAll.isPending} accessibilityRole="button" hitSlop={8}>
          <T weight="medium" size={14} color={colors.primary}>{t.markAllRead}</T>
        </Pressable>
      }
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, flexDirection: rtl ? 'row-reverse' : 'row' }}>
        {(['ALL', 'APPOINTMENT', 'RESULT', 'MEDICINE', 'PAYMENT'] as const).map((k) => (
          <Chip key={k} label={t[`kind_${k}`]} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </ScrollView>
      {list.isLoading ? <Loading /> : null}
      <ErrorView error={list.error} onRetry={() => void list.refetch()} />
      {list.isSuccess && rows.length === 0 ? <Empty text={t.noNotifications} /> : null}
      {today.length ? <Section title={t.today}>{today.map(item)}</Section> : null}
      {earlier.length ? <Section title={t.earlier}>{earlier.map(item)}</Section> : null}
    </Screen>
  );
}
