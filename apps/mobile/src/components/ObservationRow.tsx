import type { ObservationDto } from '@hospital/shared';
import { Pressable, View } from 'react-native';
import { useI18n } from '@/lib/i18n';
import { Badge, Row, T, colors, flagTone } from './ui';

/** One test value with its normal range drawn as a bar. */
export function ObservationRow({ o, onPress }: { o: ObservationDto; onPress?: () => void }) {
  const { t, rtl } = useI18n();
  const n = Number(o.value);
  const lo = o.referenceLow;
  const hi = o.referenceHigh;
  let pos: number | null = null;
  if (Number.isFinite(n) && lo !== null && hi !== null && hi > lo) {
    const span = hi - lo;
    pos = Math.min(1, Math.max(0, (n - (lo - span * 0.5)) / (span * 2)));
  }
  const range = lo !== null && hi !== null ? `${lo}–${hi}` : hi !== null ? `< ${hi}` : lo !== null ? `> ${lo}` : '';
  return (
    <Pressable style={{ gap: 6, paddingVertical: 8 }} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T weight="medium" style={{ flex: 1 }}>{o.name}</T>
        <Row gap={6}>
          <T weight="bold" size={16}>{o.value}</T>
          <T size={13} color={colors.muted}>{o.unit ?? ''}</T>
        </Row>
      </Row>
      {pos !== null ? (
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.bg, overflow: 'visible', flexDirection: rtl ? 'row-reverse' : 'row' }}>
          <View style={{ position: 'absolute', left: '25%', width: '50%', height: 6, borderRadius: 3, backgroundColor: colors.primarySoft }} />
          <View style={{ position: 'absolute', [rtl ? 'right' : 'left']: `${pos * 100}%`, top: -3, width: 12, height: 12, marginLeft: rtl ? 0 : -6, marginRight: rtl ? -6 : 0, borderRadius: 6, borderWidth: 2, borderColor: '#fff', backgroundColor: o.flag === 'NORMAL' ? colors.primary : colors.warn }} />
        </View>
      ) : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={12} color={colors.muted}>{range ? `${t.normalRange} ${range}` : ''}</T>
        {o.flag ? <Badge label={t[`flag_${o.flag}`]} tone={flagTone(o.flag)} /> : null}
      </Row>
    </Pressable>
  );
}
