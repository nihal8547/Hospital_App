import type { DoseDto } from '@hospital/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { api, keys } from '@/lib/api';
import { Row, T, colors } from './ui';

export function DoseRow({ dose, patientId }: { dose: DoseDto; patientId: string }) {
  const qc = useQueryClient();
  const mark = useMutation({
    mutationFn: (taken: boolean) => api.markDose(patientId, dose.prescriptionId, dose.scheduledFor, taken),
    // Update the screen at once; the server answer only confirms it.
    onMutate: async (taken) => {
      const flip = (list?: DoseDto[]) =>
        list?.map((d) => (d.prescriptionId === dose.prescriptionId && d.scheduledFor === dose.scheduledFor ? { ...d, taken } : d));
      qc.setQueryData<DoseDto[]>(keys.doses(patientId), flip);
      qc.setQueryData(keys.home(patientId), (h: { doses: DoseDto[] } | undefined) => (h ? { ...h, doses: flip(h.doses) ?? [] } : h));
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: keys.doses(patientId) });
      void qc.invalidateQueries({ queryKey: keys.home(patientId) });
    },
  });
  return (
    <Row gap={12} style={{ paddingVertical: 8 }}>
      <View style={{ width: 52 }}>
        <T weight="semibold" size={14} color={colors.muted}>{dose.time}</T>
      </View>
      <View style={{ flex: 1 }}>
        <T weight="semibold" style={dose.taken ? { color: colors.muted } : undefined}>{dose.drugName}</T>
        <T size={13} color={colors.muted}>{dose.dose}</T>
      </View>
      <Pressable
        onPress={() => mark.mutate(!dose.taken)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: dose.taken }}
        accessibilityLabel={`${dose.drugName} ${dose.time}`}
        hitSlop={10}
        style={{
          width: 30,
          height: 30,
          borderRadius: 15,
          borderWidth: 2,
          borderColor: dose.taken ? colors.primary : colors.border,
          backgroundColor: dose.taken ? colors.primary : colors.card,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {dose.taken ? <Check size={16} color="#fff" strokeWidth={3} /> : null}
      </Pressable>
    </Row>
  );
}
