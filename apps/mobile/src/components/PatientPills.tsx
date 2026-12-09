import { ScrollView } from 'react-native';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';
import { Chip } from './ui';

/** Switch between self and family members. Hidden when the account has one profile. */
export function PatientPills() {
  const { patients, selected, select } = usePatient();
  const { name, rtl } = useI18n();
  if (patients.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, flexDirection: rtl ? 'row-reverse' : 'row' }}>
      {patients.map((p) => (
        <Chip key={p.id} label={name(p).split(' ')[0] ?? ''} selected={p.id === selected?.id} onPress={() => select(p.id)} />
      ))}
    </ScrollView>
  );
}
