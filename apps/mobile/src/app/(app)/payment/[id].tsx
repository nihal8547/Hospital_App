import type { PaymentMethod } from '@hospital/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Building2, Check, CreditCard, Landmark, ShieldCheck, Smartphone } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Button, Card, Divider, ErrorView, Loading, Row, Screen, Section, T, colors } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

export default function PaymentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, fmt, name } = useI18n();
  const qc = useQueryClient();
  const appt = useQuery({ queryKey: keys.appointment(id), queryFn: () => api.appointment(id), staleTime: 0 });
  const [method, setMethod] = useState<PaymentMethod>(Platform.OS === 'ios' ? 'APPLE_PAY' : 'QATAR_DEBIT');

  const methods: { value: PaymentMethod; label: string; sub?: string; Icon: typeof CreditCard }[] = [
    ...(Platform.OS === 'ios' ? [{ value: 'APPLE_PAY' as const, label: t.applePay, Icon: Smartphone }] : []),
    { value: 'QATAR_DEBIT', label: t.qatarDebit, sub: t.qatarDebitSub, Icon: Landmark },
    { value: 'CARD', label: t.card, sub: 'Visa / Mastercard', Icon: CreditCard },
    { value: 'PAY_AT_CLINIC', label: t.payAtClinic, Icon: Building2 },
  ];

  const confirm = useMutation({
    mutationFn: () => api.confirm(id, { paymentMethod: method }),
    onSuccess: (a) => {
      qc.setQueryData(keys.appointment(a.id), a);
      void qc.invalidateQueries({ queryKey: keys.appointments });
      void qc.invalidateQueries({ queryKey: keys.home(a.patient.id) });
      void qc.invalidateQueries({ queryKey: keys.patients });
      router.dismissTo({ pathname: '/appointments/[id]', params: { id: a.id, new: '1' } });
    },
  });

  const a = appt.data;
  if (appt.isLoading) return <Screen back><Loading /></Screen>;
  if (!a) return <Screen back><ErrorView error={appt.error} /></Screen>;
  const pays = method !== 'PAY_AT_CLINIC';

  return (
    <Screen
      back
      title={t.payment}
      footer={
        <>
          <Button label={pays ? `${t.pay} ${t.qar} ${a.amountQar ?? 0}` : t.confirmBooking} onPress={() => confirm.mutate()} loading={confirm.isPending} />
          <T size={12} color={colors.muted} center>{t.testPayment}</T>
        </>
      }
    >
      <Card>
        <T weight="semibold" animate>{name(a.practitioner)}</T>
        <T size={13} color={colors.muted}>{a.practitioner.specialty} · {a.visitType === 'VIDEO' ? t.video : name(a.branch)}</T>
        <T size={14} weight="medium">{fmt.dateTime(a.startsAt)}</T>
        <Divider />
        <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
          <T color={colors.muted}>{t.consultationFee}</T>
          <T weight="bold" size={18}>{t.qar} {a.amountQar ?? 0}</T>
        </Row>
      </Card>
      <T size={13} color={colors.warn} animate>{t.heldFor}</T>

      <Section title={t.payWith}>
        <View style={{ gap: 10 }}>
          {methods.map(({ value, label, sub, Icon }) => {
            const on = value === method;
            return (
              <Pressable key={value} onPress={() => setMethod(value)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                <Card style={on ? { borderColor: colors.primary, borderWidth: 2 } : undefined}>
                  <Row gap={12}>
                    <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon size={20} color={colors.primary} strokeWidth={1.8} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T weight="semibold">{label}</T>
                      {sub ? <T size={13} color={colors.muted}>{sub}</T> : null}
                    </View>
                    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                      {on ? <Check size={13} color="#fff" strokeWidth={3} /> : null}
                    </View>
                  </Row>
                </Card>
              </Pressable>
            );
          })}
        </View>
      </Section>
      <Row gap={8}>
        <ShieldCheck size={16} color={colors.primary} strokeWidth={1.8} />
        <T size={13} color={colors.muted}>{t.freeCancel}</T>
      </Row>
      <ErrorView error={confirm.error} />
    </Screen>
  );
}
