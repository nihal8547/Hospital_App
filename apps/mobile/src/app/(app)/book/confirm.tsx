import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, ErrorText, Field, Muted, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';

export default function ConfirmScreen() {
  const { appointmentId } = useLocalSearchParams<{ appointmentId: string }>();
  const [reason, setReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'PAY_AT_CLINIC' | 'INSURANCE'>('PAY_AT_CLINIC');
  const queryClient = useQueryClient();

  const confirm = useMutation({
    mutationFn: () => api.confirm(appointmentId, { reason: reason || undefined, paymentMethod }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['appointments'] });
      router.dismissAll();
      router.navigate('/');
    },
  });

  return (
    <Screen>
      <Title>{t.confirmBooking}</Title>
      <Muted>{t.heldFor}</Muted>
      <Field label={t.reason} value={reason} onChangeText={setReason} multiline maxLength={500} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label={t.payAtClinic} selected={paymentMethod === 'PAY_AT_CLINIC'} onPress={() => setPaymentMethod('PAY_AT_CLINIC')} />
        <Chip label={t.insurance} selected={paymentMethod === 'INSURANCE'} onPress={() => setPaymentMethod('INSURANCE')} />
      </View>
      <Button label={t.confirmBooking} loading={confirm.isPending} onPress={() => confirm.mutate()} />
      <ErrorText error={confirm.error} />
    </Screen>
  );
}
