import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Bell, CalendarDays, ChevronRight, Globe, LogOut, MessageCircle, Users } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { Avatar, Card, Divider, Row, Screen, Segmented, T, colors } from '@/components/ui';
import { ApiError, api, keys } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n, type Lang } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

function Item({ icon, label, sub, onPress, right }: { icon: ReactNode; label: string; sub?: string; onPress?: () => void; right?: ReactNode }) {
  const { rtl } = useI18n();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={{ paddingVertical: 10 }}>
      <Row gap={12}>
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
        <View style={{ flex: 1 }}>
          <T weight="medium">{label}</T>
          {sub ? <T size={12} color={colors.muted}>{sub}</T> : null}
        </View>
        {right ?? (onPress ? <ChevronRight size={18} color={colors.muted} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined} /> : null)}
      </Row>
    </Pressable>
  );
}

export default function ProfileScreen() {
  const { t, lang, setLang, name } = useI18n();
  const { signOut } = useAuth();
  const { patients } = usePatient();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: keys.me, queryFn: api.me });
  // WhatsApp settings come from the messaging service; hide the switch if it is not running.
  const wa = useQuery({ queryKey: keys.whatsapp, queryFn: api.whatsapp, retry: false, staleTime: 5 * 60_000 });
  const setWa = useMutation({
    mutationFn: (enabled: boolean) => api.setWhatsapp(enabled),
    onSuccess: (v) => qc.setQueryData(keys.whatsapp, v),
  });
  const saveLang = useMutation({ mutationFn: (l: Lang) => api.setLanguage(l) });
  const self = patients.find((p) => p.relationship === 'SELF');
  const icon = (I: typeof Bell) => <I size={18} color={colors.primary} strokeWidth={1.8} />;
  const waAvailable = wa.isSuccess || !(wa.error instanceof ApiError && wa.error.status === 404);

  return (
    <Screen title={t.profile}>
      <Card>
        <Row gap={14}>
          <Avatar name={self?.fullNameEn ?? '?'} size={56} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={18} animate>{self ? name(self) : ''}</T>
            <T color={colors.muted} style={{ writingDirection: 'ltr' }}>{me.data?.phone ?? ''}</T>
          </View>
        </Row>
      </Card>

      <Card style={{ paddingVertical: 6 }}>
        <Item icon={icon(Users)} label={t.family} sub={`${patients.length}`} onPress={() => router.push('/family')} />
        <Divider />
        <Item icon={icon(CalendarDays)} label={t.appointments} onPress={() => router.push('/appointments')} />
        <Divider />
        <Item icon={icon(Bell)} label={t.notifications} sub={me.data?.unreadNotifications ? `${me.data.unreadNotifications}` : undefined} onPress={() => router.push('/notifications')} />
        {waAvailable && wa.isSuccess ? (
          <>
            <Divider />
            <Item
              icon={icon(MessageCircle)}
              label={t.whatsapp}
              sub={t.whatsappSub}
              right={<Switch value={wa.data.enabled} onValueChange={(v) => setWa.mutate(v)} disabled={setWa.isPending} trackColor={{ true: colors.primary }} />}
            />
          </>
        ) : null}
      </Card>

      <Card>
        <Row gap={12}>
          {icon(Globe)}
          <T weight="medium" style={{ flex: 1 }}>{t.language}</T>
        </Row>
        <Segmented<Lang>
          value={lang}
          onChange={(l) => {
            setLang(l);
            saveLang.mutate(l);
          }}
          options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]}
        />
      </Card>

      <Card style={{ paddingVertical: 6 }}>
        <Item icon={<LogOut size={18} color={colors.maroon} strokeWidth={1.8} />} label={t.logout} onPress={() => void signOut()} />
      </Card>
    </Screen>
  );
}
