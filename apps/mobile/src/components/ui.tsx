import { router } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useI18n } from '@/lib/i18n';

export const colors = {
  primary: '#0B6E6A',
  primarySoft: '#E3F1F0',
  text: '#0F1B2D',
  muted: '#5B6675',
  border: '#E3E8EC',
  bg: '#F5F7F8',
  card: '#FFFFFF',
  maroon: '#8A1538',
  maroonSoft: '#F7E7EC',
  warn: '#9A4A00',
  warnSoft: '#FDF1E3',
  good: '#0B6E6A',
};

let reduceMotion = false;
void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
  reduceMotion = v;
});

type Weight = 'regular' | 'medium' | 'semibold' | 'bold';
const FONTS: Record<'en' | 'ar', Record<Weight, string>> = {
  en: { regular: 'Inter_400Regular', medium: 'Inter_500Medium', semibold: 'Inter_600SemiBold', bold: 'Inter_700Bold' },
  ar: { regular: 'IBMPlexSansArabic_400Regular', medium: 'IBMPlexSansArabic_500Medium', semibold: 'IBMPlexSansArabic_600SemiBold', bold: 'IBMPlexSansArabic_700Bold' },
};

/**
 * All text in the app. `animate` fades and lifts the text in once, when it first mounts.
 * This is the only animation in the app, on purpose: text only and short. It is skipped
 * when the phone's "reduce motion" setting is on.
 */
export function T({
  children,
  weight = 'regular',
  size = 15,
  color = colors.text,
  style,
  animate,
  lines,
  center,
}: {
  children: ReactNode;
  weight?: Weight;
  size?: number;
  color?: string;
  style?: StyleProp<TextStyle>;
  animate?: boolean | number;
  lines?: number;
  center?: boolean;
}) {
  const { lang, rtl } = useI18n();
  const anim = useRef(new Animated.Value(animate && !reduceMotion ? 0 : 1)).current;
  useEffect(() => {
    if (!animate || reduceMotion) return;
    const delay = typeof animate === 'number' ? animate : 0;
    Animated.timing(anim, { toValue: 1, duration: 320, delay, useNativeDriver: true }).start();
  }, [anim, animate]);
  const base: TextStyle = {
    fontFamily: FONTS[lang][weight],
    fontSize: size,
    lineHeight: Math.round(size * (lang === 'ar' ? 1.55 : 1.4)),
    color,
    textAlign: center ? 'center' : rtl ? 'right' : 'left',
    writingDirection: rtl ? 'rtl' : 'ltr',
  };
  const motion = animate
    ? { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }
    : null;
  return (
    <Animated.Text numberOfLines={lines} style={[base, motion, style]}>
      {children}
    </Animated.Text>
  );
}

export function Row({ children, style, gap = 8 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  const { rtl } = useI18n();
  return <View style={[{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Screen({
  children,
  title,
  back,
  right,
  scroll = true,
  footer,
}: {
  children: ReactNode;
  title?: string;
  back?: boolean;
  right?: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
}) {
  const { rtl } = useI18n();
  const Back = rtl ? ChevronRight : ChevronLeft;
  const header =
    title || back || right ? (
      <Row style={styles.header}>
        {back ? (
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back" style={styles.iconBtn}>
            <Back size={22} color={colors.text} strokeWidth={1.8} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>{title ? <T weight="semibold" size={back ? 17 : 22} animate>{title}</T> : null}</View>
        {right}
      </Row>
    ) : null;
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      {header}
      {scroll ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, { flex: 1 }]}>{children}</View>
      )}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Card({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.card, style, pressed && { opacity: 0.75 }]} accessibilityRole="button">
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T weight="semibold" size={16} animate>{title}</T>
        {action ? (
          <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
            <T weight="medium" size={14} color={colors.primary}>{action}</T>
          </Pressable>
        ) : null}
      </Row>
      {children}
    </View>
  );
}

export function Button({
  label,
  onPress,
  disabled,
  loading,
  variant = 'primary',
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  icon?: ReactNode;
}) {
  const bg = { primary: colors.primary, secondary: colors.primarySoft, danger: colors.maroonSoft, ghost: 'transparent' }[variant];
  const fg = { primary: '#fff', secondary: colors.primary, danger: colors.maroon, ghost: colors.primary }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, variant === 'ghost' && { borderWidth: 1, borderColor: colors.border }]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Row gap={8}>
          {icon}
          <T weight="semibold" size={16} color={fg}>{label}</T>
        </Row>
      )}
    </Pressable>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const { rtl } = useI18n();
  return (
    <View style={{ gap: 6 }}>
      <T weight="medium" size={14} color={colors.muted}>{label}</T>
      <TextInput placeholderTextColor={colors.muted} style={[styles.input, { textAlign: rtl ? 'right' : 'left' }, style]} {...props} />
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, selected && { backgroundColor: colors.primary, borderColor: colors.primary }]}
    >
      <T weight="medium" size={14} color={selected ? '#fff' : colors.text}>{label}</T>
    </Pressable>
  );
}

export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <Row gap={4} style={styles.segment}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onChange(o.value)}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.value === value }}
          style={[styles.segmentItem, o.value === value && styles.segmentActive]}
        >
          <T weight={o.value === value ? 'semibold' : 'medium'} size={14} color={o.value === value ? colors.text : colors.muted} center>
            {o.label}
          </T>
        </Pressable>
      ))}
    </Row>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const [bg, fg] = {
    neutral: [colors.bg, colors.muted],
    good: [colors.primarySoft, colors.primary],
    warn: [colors.warnSoft, colors.warn],
    bad: [colors.maroonSoft, colors.maroon],
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <T weight="semibold" size={12} color={fg}>{label}</T>
    </View>
  );
}

export function flagTone(flag: string | null | undefined): 'good' | 'warn' | 'bad' | 'neutral' {
  if (flag === 'NORMAL') return 'good';
  if (flag === 'HIGH' || flag === 'LOW') return 'warn';
  if (flag === 'CRITICAL') return 'bad';
  return 'neutral';
}

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const initials = name
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
      <T weight="semibold" size={size * 0.36} color={colors.primary}>{initials}</T>
    </View>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />;
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  if (!error) return null;
  return (
    <Card style={{ backgroundColor: colors.maroonSoft, borderColor: colors.maroonSoft }}>
      <T color={colors.maroon}>{error instanceof Error ? error.message : t.error}</T>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button">
          <T weight="semibold" color={colors.maroon}>{t.retry}</T>
        </Pressable>
      ) : null}
    </Card>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <View style={{ paddingVertical: 32 }}>
      <T color={colors.muted} center animate>{text}</T>
    </View>
  );
}

export function Loading() {
  return <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8, minHeight: 48 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  content: { padding: 20, paddingTop: 8, gap: 16, paddingBottom: 32 },
  footer: { padding: 20, paddingBottom: 28, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border, gap: 8 },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 16, gap: 6 },
  button: { borderRadius: 14, paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    backgroundColor: colors.card,
    color: colors.text,
    fontFamily: 'Inter_400Regular',
  },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.card },
  segment: { backgroundColor: '#EBEFF1', borderRadius: 12, padding: 4 },
  segmentItem: { flex: 1, paddingVertical: 8, borderRadius: 9 },
  segmentActive: { backgroundColor: colors.card, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
});
