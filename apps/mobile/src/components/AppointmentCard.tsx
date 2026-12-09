import type { AppointmentDto } from '@hospital/shared';
import { router } from 'expo-router';
import { CalendarDays, MapPin, Video } from 'lucide-react-native';
import { View } from 'react-native';
import { useI18n } from '@/lib/i18n';
import { Avatar, Badge, Card, Row, T, colors } from './ui';

export function AppointmentCard({ a, highlight }: { a: AppointmentDto; highlight?: boolean }) {
  const { t, fmt, name } = useI18n();
  const fg = highlight ? '#fff' : colors.text;
  const sub = highlight ? 'rgba(255,255,255,0.8)' : colors.muted;
  const tone = a.status === 'BOOKED' ? 'good' : a.status === 'CANCELLED' || a.status === 'NO_SHOW' ? 'bad' : 'neutral';
  return (
    <Card
      onPress={() => router.push({ pathname: '/appointments/[id]', params: { id: a.id } })}
      style={highlight ? { backgroundColor: colors.primary, borderColor: colors.primary } : undefined}
    >
      <Row gap={12}>
        <Avatar name={a.practitioner.nameEn} />
        <View style={{ flex: 1 }}>
          <T weight="semibold" color={fg}>{name(a.practitioner)}</T>
          <T size={13} color={sub}>{a.practitioner.specialty} · {name(a.patient).split(' ')[0]}</T>
        </View>
        {!highlight ? <Badge label={t[`status_${a.status}`]} tone={tone} /> : null}
      </Row>
      <Row gap={16} style={{ marginTop: 8 }}>
        <Row gap={6}>
          <CalendarDays size={16} color={sub} strokeWidth={1.8} />
          <T size={13} weight="medium" color={fg}>{fmt.dateTime(a.startsAt)}</T>
        </Row>
        <Row gap={6}>
          {a.visitType === 'VIDEO' ? <Video size={16} color={sub} strokeWidth={1.8} /> : <MapPin size={16} color={sub} strokeWidth={1.8} />}
          <T size={13} color={fg}>{a.visitType === 'VIDEO' ? t.video : (a.branch.area ?? name(a.branch))}</T>
        </Row>
      </Row>
    </Card>
  );
}
