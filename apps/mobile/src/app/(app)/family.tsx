import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { View } from 'react-native';
import { Avatar, Badge, Button, Card, Row, Screen, T, colors } from '@/components/ui';
import { useI18n } from '@/lib/i18n';
import { usePatient } from '@/lib/patient';

function age(dob: string): number {
  const d = new Date(dob);
  const now = new Date();
  let a = now.getFullYear() - d.getFullYear();
  if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) a -= 1;
  return a;
}

export default function FamilyScreen() {
  const { t, fmt, name } = useI18n();
  const { patients, selected, select } = usePatient();
  return (
    <Screen back title={t.family}>
      {patients.map((p) => (
        <Card
          key={p.id}
          onPress={() => {
            select(p.id);
            router.dismissTo('/');
          }}
          style={p.id === selected?.id ? { borderColor: colors.primary, borderWidth: 2 } : undefined}
        >
          <Row gap={12}>
            <Avatar name={p.fullNameEn} size={48} />
            <View style={{ flex: 1 }}>
              <T weight="semibold">{name(p)}</T>
              <T size={13} color={colors.muted}>{t[`rel_${p.relationship}`]} · {age(p.dateOfBirth)}</T>
            </View>
            {p.nextAppointmentAt ? <Badge label={fmt.date(p.nextAppointmentAt)} tone="good" /> : null}
          </Row>
        </Card>
      ))}
      <Button label={t.addMember} variant="secondary" icon={<Plus size={18} color={colors.primary} />} onPress={() => router.push('/family-new')} />
    </Screen>
  );
}
