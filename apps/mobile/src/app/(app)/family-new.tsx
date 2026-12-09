import { router } from 'expo-router';
import { ProfileForm } from '@/components/ProfileForm';
import { Screen } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

export default function NewFamilyMember() {
  const { t } = useI18n();
  const { select } = usePatient();
  return (
    <Screen back title={t.addMember}>
      <ProfileForm
        self={false}
        onDone={(id) => {
          select(id);
          router.back();
        }}
      />
    </Screen>
  );
}
