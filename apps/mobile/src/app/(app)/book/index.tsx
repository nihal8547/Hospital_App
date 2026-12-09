import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { Card, Chip, ErrorText, Loading, Muted, Screen } from '@/components/ui';
import { api } from '@/lib/api';
import { language, t } from '@/lib/i18n';

export default function DoctorsScreen() {
  const [specialty, setSpecialty] = useState<string | undefined>();
  const all = useQuery({ queryKey: ['practitioners'], queryFn: () => api.practitioners() });
  const specialties = [...new Set((all.data ?? []).map((p) => p.specialty))].sort((a, b) => a.localeCompare(b));
  const doctors = (all.data ?? []).filter((p) => !specialty || p.specialty === specialty);

  return (
    <Screen>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label={t.allSpecialties} selected={!specialty} onPress={() => setSpecialty(undefined)} />
        {specialties.map((s) => (
          <Chip key={s} label={s} selected={specialty === s} onPress={() => setSpecialty(s)} />
        ))}
      </ScrollView>
      {all.isLoading ? <Loading /> : null}
      <ErrorText error={all.error} />
      {doctors.map((d) => (
        <Card key={d.id} onPress={() => router.push({ pathname: '/book/[practitionerId]', params: { practitionerId: d.id, name: d.nameEn } })}>
          <Text style={{ fontWeight: '600', textAlign: 'left' }}>{language === 'ar' && d.nameAr ? d.nameAr : d.nameEn}</Text>
          <Muted>
            {d.specialty} · {language === 'ar' && d.branch.nameAr ? d.branch.nameAr : d.branch.nameEn}
          </Muted>
          <Muted>{d.languages.join(', ').toUpperCase()}</Muted>
        </Card>
      ))}
    </Screen>
  );
}
