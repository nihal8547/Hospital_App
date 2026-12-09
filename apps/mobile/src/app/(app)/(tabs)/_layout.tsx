import { Tabs } from 'expo-router';
import { FlaskConical, House, Pill, Stethoscope, UserRound } from 'lucide-react-native';
import { colors } from '@/components/ui';
import { useI18n } from '@/lib/i18n';

export default function TabsLayout() {
  const { t, lang, rtl } = useI18n();
  const font = lang === 'ar' ? 'IBMPlexSansArabic_500Medium' : 'Inter_500Medium';
  const icon =
    (Icon: typeof House) =>
    ({ color, focused }: { color: unknown; focused: boolean }) => <Icon size={22} color={String(color)} strokeWidth={focused ? 2.2 : 1.8} />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: font, fontSize: 11 },
        tabBarStyle: { borderTopColor: colors.border, flexDirection: rtl ? 'row-reverse' : 'row' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t.home, tabBarIcon: icon(House) }} />
      <Tabs.Screen name="book" options={{ title: t.doctors, tabBarIcon: icon(Stethoscope) }} />
      <Tabs.Screen name="results" options={{ title: t.labs, tabBarIcon: icon(FlaskConical) }} />
      <Tabs.Screen name="medicines" options={{ title: t.medicines, tabBarIcon: icon(Pill) }} />
      <Tabs.Screen name="profile" options={{ title: t.profile, tabBarIcon: icon(UserRound) }} />
    </Tabs>
  );
}
