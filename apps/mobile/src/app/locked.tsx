import { useEffect } from 'react';
import { View } from 'react-native';
import { Button, Screen, T, colors } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

export default function LockedScreen() {
  const { unlock, signOut } = useAuth();
  const { t } = useI18n();
  useEffect(() => {
    void unlock();
  }, [unlock]);
  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 12 }}>
        <T weight="bold" size={28} color={colors.primary} animate>{t.appName}</T>
        <T color={colors.muted} animate={80}>{t.locked}</T>
      </View>
      <View style={{ gap: 10 }}>
        <Button label={t.unlock} onPress={() => void unlock()} />
        <Button label={t.logout} variant="ghost" onPress={() => void signOut()} />
      </View>
    </Screen>
  );
}
