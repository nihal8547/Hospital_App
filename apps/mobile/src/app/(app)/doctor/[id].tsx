import type { VisitType } from '@hospital/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Languages, MapPin, Star } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { PatientPills } from '@/components/PatientPills';
import { Avatar, Button, Card, Chip, Empty, ErrorView, Loading, Row, Screen, Section, Segmented, T, colors } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { dateAtNoon, nextDays } from '@/lib/dates';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

export default function DoctorScreen() {
  const { id, reschedule } = useLocalSearchParams<{ id: string; reschedule?: string }>();
  const { t, fmt, name, rtl } = useI18n();
  const { selected } = usePatient();
  const qc = useQueryClient();
  const days = nextDays(14);
  const [day, setDay] = useState(days[0]!);
  const [slotId, setSlotId] = useState<string | null>(null);
  const [visitType, setVisitType] = useState<VisitType>('IN_CLINIC');

  const doctor = useQuery({ queryKey: keys.doctor(id), queryFn: () => api.practitioner(id) });
  const slots = useQuery({ queryKey: keys.slots(id, day), queryFn: () => api.slots(id, day) });
  const d = doctor.data;

  const book = useMutation({
    mutationFn: () => (reschedule ? api.reschedule(reschedule, slotId!) : api.hold(slotId!, selected!.id, visitType)),
    onSuccess: (a) => {
      void qc.invalidateQueries({ queryKey: keys.slots(id, day) });
      if (reschedule) {
        void qc.invalidateQueries({ queryKey: keys.appointments });
        void qc.invalidateQueries({ queryKey: keys.home(a.patient.id) });
        router.replace({ pathname: '/appointments/[id]', params: { id: a.id } });
      } else {
        router.push({ pathname: '/payment/[id]', params: { id: a.id } });
      }
    },
    onError: () => {
      setSlotId(null);
      void qc.invalidateQueries({ queryKey: keys.slots(id, day) });
    },
  });

  if (doctor.isLoading) return <Screen back><Loading /></Screen>;
  if (!d) return <Screen back><ErrorView error={doctor.error} /></Screen>;

  return (
    <Screen
      back
      title={reschedule ? t.reschedule : t.bookAppointment}
      footer={
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <T size={13} color={colors.muted}>{t.consultationFee}</T>
            <T weight="bold" size={20}>{t.qar} {d.feeQar}</T>
          </View>
          <View style={{ width: 170 }}>
            <Button label={t.continue} onPress={() => book.mutate()} disabled={!slotId} loading={book.isPending} />
          </View>
        </Row>
      }
    >
      <Card>
        <Row gap={14}>
          <Avatar name={d.nameEn} size={64} />
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="bold" size={18} animate>{name(d)}</T>
            <T color={colors.muted} size={14}>{d.title || d.specialty}</T>
            <Row gap={10}>
              {d.rating ? (
                <Row gap={4}>
                  <Star size={13} color={colors.warn} fill={colors.warn} />
                  <T size={13} weight="medium">{d.rating.toFixed(1)} · {d.reviewCount} {t.reviews}</T>
                </Row>
              ) : null}
              <T size={13} color={colors.muted}>{d.yearsExperience} {t.years}</T>
            </Row>
          </View>
        </Row>
        <Row gap={6} style={{ marginTop: 8 }}>
          <MapPin size={15} color={colors.muted} strokeWidth={1.8} />
          <T size={13} color={colors.muted}>{name(d.branch)}</T>
          <Languages size={15} color={colors.muted} strokeWidth={1.8} style={{ marginHorizontal: 4 }} />
          <T size={13} color={colors.muted}>{d.languages.join(', ').toUpperCase()}</T>
        </Row>
        {d.bio ? <T size={14} style={{ marginTop: 6 }}>{d.bio}</T> : null}
      </Card>

      {!reschedule ? <PatientPills /> : null}

      {d.offersVideo && !reschedule ? (
        <Segmented<VisitType>
          value={visitType}
          onChange={setVisitType}
          options={[
            { value: 'IN_CLINIC', label: t.inClinic },
            { value: 'VIDEO', label: t.video },
          ]}
        />
      ) : null}

      <Section title={t.pickDay}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, flexDirection: rtl ? 'row-reverse' : 'row' }}>
          {days.map((date) => {
            const { weekday, day: dn } = fmt.day(dateAtNoon(date));
            const on = date === day;
            return (
              <Pressable
                key={date}
                onPress={() => {
                  setDay(date);
                  setSlotId(null);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={{ width: 58, paddingVertical: 10, borderRadius: 14, alignItems: 'center', backgroundColor: on ? colors.primary : colors.card, borderWidth: 1, borderColor: on ? colors.primary : colors.border }}
              >
                <T size={12} color={on ? '#fff' : colors.muted} center>{weekday}</T>
                <T size={18} weight="semibold" color={on ? '#fff' : colors.text} center>{dn}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      </Section>

      <Section title={t.pickTime}>
        {slots.isLoading ? <Loading /> : null}
        <ErrorView error={slots.error ?? book.error} />
        {slots.data && slots.data.filter((s) => s.available).length === 0 ? <Empty text={t.noSlots} /> : null}
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8 }}>
          {slots.data?.filter((s) => s.available).map((s) => (
            <Chip key={s.id} label={fmt.time(s.startsAt)} selected={s.id === slotId} onPress={() => setSlotId(s.id)} />
          ))}
        </View>
      </Section>
    </Screen>
  );
}
