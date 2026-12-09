import { qatarPhone } from '@hospital/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, ErrorText, Field, Muted, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { t } from '@/lib/i18n';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [digits, setDigits] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const phone = `+974${digits}`;
  const phoneValid = qatarPhone.safeParse(phone).success;

  const request = useMutation({ mutationFn: () => api.requestOtp(phone), onSuccess: () => setStep('code') });
  const verify = useMutation({
    mutationFn: () => api.verifyOtp(phone, code),
    onSuccess: (tokens) => signIn(tokens.accessToken),
  });

  return (
    <Screen>
      <Title>{t.appName}</Title>
      {step === 'phone' ? (
        <>
          <Field
            label={`${t.phoneLabel} (+974)`}
            placeholder="55123456"
            keyboardType="number-pad"
            maxLength={8}
            value={digits}
            onChangeText={(v) => setDigits(v.replace(/\D/g, ''))}
            textContentType="telephoneNumber"
          />
          <Muted>{t.phoneHint}</Muted>
          <Button label={t.sendCode} disabled={!phoneValid} loading={request.isPending} onPress={() => request.mutate()} />
          <ErrorText error={request.error} />
        </>
      ) : (
        <>
          <Field
            label={t.codeLabel}
            keyboardType="number-pad"
            maxLength={6}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
            textContentType="oneTimeCode"
            autoComplete="sms-otp"
          />
          <Button label={t.verify} disabled={code.length !== 6} loading={verify.isPending} onPress={() => verify.mutate()} />
          <Button label={t.changeNumber} variant="secondary" onPress={() => setStep('phone')} />
          <ErrorText error={verify.error} />
        </>
      )}
    </Screen>
  );
}
