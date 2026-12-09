import { Tabs } from 'expo-router';
import { colors } from '@/components/ui';
import { t } from '@/lib/i18n';
import { PatientProvider } from '@/lib/patient';

export default function AppLayout() {
  return (
    <PatientProvider>
      <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerTitleAlign: 'center' }}>
        <Tabs.Screen name="index" options={{ title: t.home }} />
        <Tabs.Screen name="book" options={{ title: t.book, headerShown: false }} />
        <Tabs.Screen name="results" options={{ title: t.results, headerShown: false }} />
        <Tabs.Screen name="medicines" options={{ title: t.medicines }} />
        <Tabs.Screen name="profile-new" options={{ href: null, title: t.createProfile }} />
      </Tabs>
    </PatientProvider>
  );
}
