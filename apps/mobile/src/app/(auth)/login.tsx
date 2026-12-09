import { qatarPhone } from '@hospital/shared';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Button, ErrorView, Row, Screen, T, colors } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

const CODE_LENGTH = 6;

export default function LoginScreen() {
  const { signIn } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [local, setLocal] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [qidNote, setQidNote] = useState(false);
  const codeInput = useRef<ComponentRef<typeof TextInput>>(null);

  const phone = `+974${local.replace(/\D/g, '')}`;
  const phoneValid = qatarPhone.safeParse(phone).success;

  const request = useMutation({
    mutationFn: () => api.requestOtp(phone),
    onSuccess: () => {
      setSentTo(phone);
      setCode('');
      setTimeout(() => codeInput.current?.focus(), 50);
    },
  });
  const verify = useMutation({
    mutationFn: (c: string) => api.verifyOtp(sentTo!, c),
    onSuccess: (tokens) => signIn(tokens.accessToken),
    onError: () => setCode(''),
  });

  const onCode = (v: string) => {
    const c = v.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(c);
    if (c.length === CODE_LENGTH) verify.mutate(c);
  };

  return (
    <Screen
      right={
        <Pressable onPress={() => setLang(lang === 'ar' ? 'en' : 'ar')} hitSlop={10} accessibilityRole="button">
          <T weight="semibold" color={colors.primary}>{lang === 'ar' ? 'English' : 'العربية'}</T>
        </Pressable>
      }
    >
      <View style={{ gap: 8, marginTop: 24 }}>
        <T weight="bold" size={30} color={colors.primary} animate>{t.appName}</T>
        <T weight="semibold" size={22} animate={80}>{sentTo ? t.codeTitle : t.signInTitle}</T>
        <T color={colors.muted} animate={160}>{sentTo ? `${t.codeSub} ${sentTo}` : t.signInSub}</T>
      </View>

      {!sentTo ? (
        <View style={{ gap: 16 }}>
          <View style={{ gap: 6 }}>
            <T weight="medium" size={14} color={colors.muted}>{t.phoneLabel}</T>
            {/* Phone numbers are always left-to-right, also in Arabic. */}
            <View style={[styles.phoneBox, { flexDirection: 'row' }]}>
              <T weight="semibold" style={{ paddingHorizontal: 14 }}>🇶🇦 +974</T>
              <TextInput
                value={local}
                onChangeText={(v) => setLocal(v.replace(/[^\d ]/g, '').slice(0, 9))}
                keyboardType="phone-pad"
                placeholder="5512 3456"
                placeholderTextColor={colors.muted}
                autoComplete="tel"
                textContentType="telephoneNumber"
                style={styles.phoneInput}
                accessibilityLabel={t.phoneLabel}
              />
            </View>
          </View>
          <ErrorView error={request.error} />
          <Button label={t.sendCode} onPress={() => request.mutate()} disabled={!phoneValid} loading={request.isPending} />
          <Row style={{ justifyContent: 'center' }}>
            <View style={styles.rule} />
            <T size={13} color={colors.muted}>{t.or}</T>
            <View style={styles.rule} />
          </Row>
          <Button label={t.continueQid} variant="ghost" onPress={() => setQidNote(true)} />
          {qidNote ? <T size={13} color={colors.muted} center animate>{t.qidSoon}</T> : null}
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          <Pressable onPress={() => codeInput.current?.focus()} style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }} accessibilityLabel={t.codeTitle}>
            {Array.from({ length: CODE_LENGTH }, (_, i) => (
              <View key={i} style={[styles.codeBox, i === code.length && styles.codeBoxActive]}>
                <T weight="semibold" size={22} center>{code[i] ?? ''}</T>
              </View>
            ))}
          </Pressable>
          <TextInput
            ref={codeInput}
            value={code}
            onChangeText={onCode}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="sms-otp"
            maxLength={CODE_LENGTH}
            style={styles.hidden}
            autoFocus
          />
          <ErrorView error={verify.error} />
          <Button label={t.verify} onPress={() => verify.mutate(code)} disabled={code.length !== CODE_LENGTH} loading={verify.isPending} />
          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable onPress={() => setSentTo(null)} accessibilityRole="button" hitSlop={8}>
              <T weight="medium" color={colors.primary}>{t.changeNumber}</T>
            </Pressable>
            <Pressable onPress={() => request.mutate()} disabled={request.isPending} accessibilityRole="button" hitSlop={8}>
              <T weight="medium" color={colors.primary}>{t.resend}</T>
            </Pressable>
          </Row>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  phoneBox: { alignItems: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.card },
  phoneInput: { flex: 1, paddingVertical: 14, paddingRight: 14, fontSize: 17, color: colors.text, fontFamily: 'Inter_500Medium', textAlign: 'left', writingDirection: 'ltr' },
  rule: { flex: 1, height: 1, backgroundColor: colors.border },
  codeBox: { width: 48, height: 56, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, justifyContent: 'center' },
  codeBoxActive: { borderColor: colors.primary, borderWidth: 2 },
  hidden: { position: 'absolute', opacity: 0, height: 1, width: 1 },
});
