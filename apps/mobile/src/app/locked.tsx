import { useEffect } from 'react';
import { Button, Muted, Screen, Title } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { t } from '@/lib/i18n';

export default function LockedScreen() {
  const { unlock, signOut } = useAuth();
  useEffect(() => {
    void unlock();
  }, [unlock]);
  return (
    <Screen scroll={false}>
      <Title>{t.appName}</Title>
      <Muted>{t.locked}</Muted>
      <Button label={t.unlock} onPress={() => void unlock()} />
      <Button label={t.logout} variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}
