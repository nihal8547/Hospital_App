import { Stack } from 'expo-router';
import { t } from '@/lib/i18n';

export default function BookLayout() {
  return (
    <Stack screenOptions={{ headerTitleAlign: 'center' }}>
      <Stack.Screen name="index" options={{ title: t.findDoctor }} />
      <Stack.Screen name="[practitionerId]" options={{ title: t.pickTime }} />
      <Stack.Screen name="confirm" options={{ title: t.confirmBooking }} />
    </Stack>
  );
}
