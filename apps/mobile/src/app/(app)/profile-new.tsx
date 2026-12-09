import { createPatientSchema, type CreatePatientInput } from '@hospital/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, Chip, ErrorText, Field, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

export default function NewProfileScreen() {
  const { patients } = usePatient();
  const queryClient = useQueryClient();
  const hasSelf = patients.some((p) => p.relationship === 'SELF');
  const [form, setForm] = useState<CreatePatientInput>({
    fullNameEn: '',
    dateOfBirth: '',
    gender: 'MALE',
    relationship: hasSelf ? 'CHILD' : 'SELF',
  });
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (input: CreatePatientInput) => api.createPatient(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['patients'] });
      router.replace('/');
    },
  });

  const submit = () => {
    const parsed = createPatientSchema.safeParse({
      ...form,
      fullNameAr: form.fullNameAr || undefined,
      qid: form.qid || undefined,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? t.error);
    setError(null);
    save.mutate(parsed.data);
  };

  return (
    <Screen>
      <Title>{t.createProfile}</Title>
      <Field label={t.fullName} value={form.fullNameEn} onChangeText={(v) => setForm({ ...form, fullNameEn: v })} />
      <Field label={t.fullNameAr} value={form.fullNameAr ?? ''} onChangeText={(v) => setForm({ ...form, fullNameAr: v })} />
      <Field
        label={t.dob}
        placeholder="1990-05-14"
        value={form.dateOfBirth}
        onChangeText={(v) => setForm({ ...form, dateOfBirth: v })}
        keyboardType="numbers-and-punctuation"
      />
      <Field label={t.qid} keyboardType="number-pad" maxLength={11} value={form.qid ?? ''} onChangeText={(v) => setForm({ ...form, qid: v })} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label={t.male} selected={form.gender === 'MALE'} onPress={() => setForm({ ...form, gender: 'MALE' })} />
        <Chip label={t.female} selected={form.gender === 'FEMALE'} onPress={() => setForm({ ...form, gender: 'FEMALE' })} />
      </View>
      <Button label={t.save} loading={save.isPending} onPress={submit} />
      <ErrorText error={error ?? save.error} />
    </Screen>
  );
}
