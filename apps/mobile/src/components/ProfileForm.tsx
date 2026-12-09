import { createPatientSchema, type CreatePatientInput, type Relationship } from '@hospital/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { api, keys } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Button, Chip, ErrorView, Field, Row } from './ui';

/** Creates the account owner's profile (relationship SELF) or a family member. */
export function ProfileForm({ self, onDone }: { self: boolean; onDone: (id: string) => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [fullNameEn, setName] = useState('');
  const [fullNameAr, setNameAr] = useState('');
  const [dateOfBirth, setDob] = useState('');
  const [gender, setGender] = useState<'MALE' | 'FEMALE'>('FEMALE');
  const [relationship, setRel] = useState<Relationship>(self ? 'SELF' : 'CHILD');
  const [qid, setQid] = useState('');

  const input: CreatePatientInput = {
    fullNameEn: fullNameEn.trim(),
    fullNameAr: fullNameAr.trim() || undefined,
    dateOfBirth,
    gender,
    relationship,
    qid: qid.trim() || undefined,
  };
  const valid = createPatientSchema.safeParse(input).success;
  const save = useMutation({
    mutationFn: () => api.createPatient(input),
    onSuccess: async (p) => {
      await qc.invalidateQueries({ queryKey: keys.patients });
      onDone(p.id);
    },
  });

  return (
    <View style={{ gap: 14 }}>
      <Field label={t.fullName} value={fullNameEn} onChangeText={setName} autoComplete="name" />
      <Field label={t.fullNameAr} value={fullNameAr} onChangeText={setNameAr} />
      <Field label={t.dob} value={dateOfBirth} onChangeText={setDob} placeholder="1990-01-31" keyboardType="numbers-and-punctuation" />
      <Row>
        <Chip label={t.female} selected={gender === 'FEMALE'} onPress={() => setGender('FEMALE')} />
        <Chip label={t.male} selected={gender === 'MALE'} onPress={() => setGender('MALE')} />
      </Row>
      {!self ? (
        <Row style={{ flexWrap: 'wrap' }}>
          {(['CHILD', 'SPOUSE', 'PARENT', 'OTHER'] as const).map((r) => (
            <Chip key={r} label={t[`rel_${r}`]} selected={relationship === r} onPress={() => setRel(r)} />
          ))}
        </Row>
      ) : null}
      <Field label={t.qid} value={qid} onChangeText={(v) => setQid(v.replace(/\D/g, '').slice(0, 11))} keyboardType="number-pad" />
      <ErrorView error={save.error} />
      <Button label={t.save} onPress={() => save.mutate()} disabled={!valid} loading={save.isPending} />
    </View>
  );
}
