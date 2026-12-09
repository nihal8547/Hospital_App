import { Stack } from 'expo-router';
import { t } from '@/lib/i18n';

export default function ResultsLayout() {
  return (
    <Stack screenOptions={{ headerTitleAlign: 'center' }}>
      <Stack.Screen name="index" options={{ title: t.results }} />
      <Stack.Screen name="[reportId]" options={{ title: t.results }} />
    </Stack>
  );
}
