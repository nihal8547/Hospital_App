import { CANCEL_CUTOFF_HOURS } from '@hospital/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { CircleCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { AppointmentCard } from '@/components/AppointmentCard';
import { Badge, Button, Card, Divider, ErrorView, Loading, Row, Screen, T, colors } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function AppointmentScreen() {
  const { id, new: isNew } = useLocalSearchParams<{ id: string; new?: string }>();
  const { t } = useI18n();
  const qc = useQueryClient();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const appt = useQuery({ queryKey: keys.appointment(id), queryFn: () => api.appointment(id) });
  const cancel = useMutation({
    mutationFn: () => api.cancel(id),
    onSuccess: (a) => {
      qc.setQueryData(keys.appointment(id), a);
      void qc.invalidateQueries({ queryKey: keys.appointments });
      void qc.invalidateQueries({ queryKey: keys.home(a.patient.id) });
      void qc.invalidateQueries({ queryKey: keys.patients });
      setConfirmCancel(false);
    },
  });

  const a = appt.data;
  if (appt.isLoading) return <Screen back><Loading /></Screen>;
  if (!a) return <Screen back><ErrorView error={appt.error} /></Screen>;
  const changeable = a.status === 'BOOKED' && new Date(a.startsAt).getTime() - Date.now() > CANCEL_CUTOFF_HOURS * 3_600_000;
  const payLabel = a.paymentStatus === 'PAID' ? t.paid : a.paymentStatus === 'REFUNDED' ? t.refunded : t.unpaid;

  return (
    <Screen back={!isNew} title={isNew ? undefined : t.appointment}>
      {isNew && a.status === 'BOOKED' ? (
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 16 }}>
          <CircleCheck size={56} color={colors.primary} strokeWidth={1.6} />
          <T weight="bold" size={24} center animate>{t.bookingConfirmed}</T>
          <T color={colors.muted} center animate={100}>{t.bookingRef}</T>
          <T weight="bold" size={22} color={colors.primary} center animate={180}>{a.bookingRef ?? ''}</T>
        </View>
      ) : null}

      <AppointmentCard a={a} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T color={colors.muted}>{t.bookingRef}</T>
          <T weight="semibold">{a.bookingRef ?? '-'}</T>
        </Row>
        <Divider />
        <Row style={{ justifyContent: 'space-between' }}>
          <T color={colors.muted}>{t.consultationFee}</T>
          <Row gap={8}>
            <T weight="semibold">{t.qar} {a.amountQar ?? 0}</T>
            <Badge label={payLabel} tone={a.paymentStatus === 'PAID' ? 'good' : 'neutral'} />
          </Row>
        </Row>
      </Card>
      <T size={13} color={colors.muted}>{t.freeCancel}</T>
      <ErrorView error={cancel.error} />

      {isNew ? (
        <Button label={t.addToCalendar} onPress={() => router.dismissTo('/')} />
      ) : changeable ? (
        confirmCancel ? (
          <Card style={{ borderColor: colors.maroonSoft }}>
            <T weight="semibold">{t.cancelConfirm}</T>
            <Row gap={10} style={{ marginTop: 8 }}>
              <View style={{ flex: 1 }}><Button label={t.keep} variant="ghost" onPress={() => setConfirmCancel(false)} /></View>
              <View style={{ flex: 1 }}><Button label={t.cancel} variant="danger" onPress={() => cancel.mutate()} loading={cancel.isPending} /></View>
            </Row>
          </Card>
        ) : (
          <View style={{ gap: 10 }}>
            <Button label={t.reschedule} variant="secondary" onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: a.practitioner.id, reschedule: a.id } })} />
            <Button label={t.cancel} variant="danger" onPress={() => setConfirmCancel(true)} />
          </View>
        )
      ) : null}
    </Screen>
  );
}
