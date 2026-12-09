import { Stack } from 'expo-router';
import { ProfileForm } from '@/components/ProfileForm';
import { ErrorView, Loading, Screen, colors } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { PatientProvider, usePatient } from '@/lib/patient';

function Gate() {
  const { patients, isLoading, error } = usePatient();
  const { t } = useI18n();
  if (isLoading) return <Screen><Loading /></Screen>;
  if (error) return <Screen><ErrorView error={error} /></Screen>;
  if (patients.length === 0) {
    return (
      <Screen title={t.createProfile}>
        <ProfileForm self onDone={() => undefined} />
      </Screen>
    );
  }
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}

export default function AppLayout() {
  return (
    <PatientProvider>
      <Gate />
    </PatientProvider>
  );
}
