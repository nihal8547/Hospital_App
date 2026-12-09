import type { PractitionerDto } from '@hospital/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Search, Star } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Card, Chip, Empty, ErrorView, Loading, Row, T, colors } from '@/components/ui';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useDebounced } from '@/lib/useDebounced';

const SPECIALTIES = ['Cardiology', 'Paediatrics', 'Dermatology', 'General Practice'];

function DoctorCard({ d }: { d: PractitionerDto }) {
  const { t, fmt, name } = useI18n();
  return (
    <Card onPress={() => router.push({ pathname: '/doctor/[id]', params: { id: d.id } })}>
      <Row gap={12}>
        <Avatar name={d.nameEn} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="semibold">{name(d)}</T>
          <T size={13} color={colors.muted}>{d.title || d.specialty} · {d.branch.area ?? name(d.branch)}</T>
          <Row gap={10}>
            {d.rating ? (
              <Row gap={4}>
                <Star size={13} color={colors.warn} fill={colors.warn} />
                <T size={13} weight="medium">{d.rating.toFixed(1)}</T>
                <T size={13} color={colors.muted}>({d.reviewCount})</T>
              </Row>
            ) : null}
            <T size={13} color={colors.muted}>{d.yearsExperience} {t.years}</T>
          </Row>
        </View>
      </Row>
      <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
        <T size={13} color={d.nextAvailable ? colors.primary : colors.muted} weight="medium">
          {d.nextAvailable ? `${t.nextFree}: ${fmt.dateTime(d.nextAvailable)}` : t.noSlots}
        </T>
        <T weight="semibold">{t.qar} {d.feeQar}</T>
      </Row>
    </Card>
  );
}

export default function DoctorsScreen() {
  const { t, rtl } = useI18n();
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState('');
  const dq = useDebounced(q.trim());
  const list = useQuery({
    queryKey: keys.doctors(dq, specialty),
    queryFn: () => api.practitioners(dq || undefined, specialty || undefined),
    placeholderData: keepPreviousData,
  });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={{ padding: 20, paddingBottom: 8, gap: 12 }}>
        <T weight="semibold" size={22} animate>{t.findDoctor}</T>
        <Row gap={8} style={{ backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 }}>
          <Search size={18} color={colors.muted} strokeWidth={1.8} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t.searchDoctors}
            placeholderTextColor={colors.muted}
            style={{ flex: 1, paddingVertical: 12, fontSize: 15, color: colors.text, textAlign: rtl ? 'right' : 'left' }}
            returnKeyType="search"
            autoCorrect={false}
          />
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, flexDirection: rtl ? 'row-reverse' : 'row' }}>
          <Chip label={t.all} selected={!specialty} onPress={() => setSpecialty('')} />
          {SPECIALTIES.map((s) => (
            <Chip key={s} label={s} selected={specialty === s} onPress={() => setSpecialty(specialty === s ? '' : s)} />
          ))}
        </ScrollView>
      </View>
      {list.isLoading ? <Loading /> : null}
      <View style={{ paddingHorizontal: 20 }}>
        <ErrorView error={list.error} onRetry={() => void list.refetch()} />
      </View>
      <FlatList
        data={list.data ?? []}
        keyExtractor={(d) => d.id}
        renderItem={({ item }) => <DoctorCard d={item} />}
        contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 12 }}
        ListEmptyComponent={list.isSuccess ? <Empty text={t.noDoctors} /> : undefined}
        keyboardShouldPersistTaps="handled"
      />
    </SafeAreaView>
  );
}
