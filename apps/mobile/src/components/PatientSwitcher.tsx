import { ScrollView } from 'react-native';
import { usePatient } from '@/lib/patient';
import { language } from '@/lib/i18n';
import { Chip } from './ui';

/** Shown when the account manages more than one patient (for example, children). */
export function PatientSwitcher() {
  const { patients, selected, select } = usePatient();
  if (patients.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {patients.map((p) => (
        <Chip
          key={p.id}
          label={language === 'ar' && p.fullNameAr ? p.fullNameAr : p.fullNameEn}
          selected={selected?.id === p.id}
          onPress={() => select(p.id)}
        />
      ))}
    </ScrollView>
  );
}
