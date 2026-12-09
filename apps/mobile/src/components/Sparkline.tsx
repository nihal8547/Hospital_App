import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { colors } from './ui';

/** Small line chart; draws no axes. Values oldest first. */
export function Sparkline({ values, width = 120, height = 40, color = colors.primary }: { values: number[]; width?: number; height?: number; color?: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (width - 8) + 4, height - 4 - ((v - min) / span) * (height - 8)] as const);
  const last = pts[pts.length - 1]!;
  return (
    <Svg width={width} height={height}>
      <Polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={last[0]} cy={last[1]} r={3.5} fill={color} />
    </Svg>
  );
}

/** Trend chart with a shaded normal band and value labels. */
export function TrendChart({
  points,
  low,
  high,
  width,
  height = 200,
  labels,
}: {
  points: number[];
  low: number | null;
  high: number | null;
  width: number;
  height?: number;
  labels: string[];
}) {
  if (points.length === 0) return null;
  const padX = 24;
  const padTop = 24;
  const padBottom = 28;
  const all = [...points, ...(low !== null ? [low] : []), ...(high !== null ? [high] : [])];
  const min = Math.min(...all) * 0.95;
  const max = Math.max(...all) * 1.05;
  const y = (v: number) => padTop + (1 - (v - min) / (max - min || 1)) * (height - padTop - padBottom);
  const x = (i: number) => (points.length === 1 ? width / 2 : padX + (i / (points.length - 1)) * (width - padX * 2));
  return (
    <Svg width={width} height={height}>
      {low !== null || high !== null ? (
        <Rect x={0} width={width} y={y(high ?? max)} height={Math.max(0, y(low ?? min) - y(high ?? max))} fill={colors.primarySoft} />
      ) : null}
      {high !== null ? <Line x1={0} x2={width} y1={y(high)} y2={y(high)} stroke={colors.primary} strokeDasharray="4 4" strokeWidth={1} /> : null}
      <Polyline points={points.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={colors.text} strokeWidth={2} strokeLinejoin="round" />
      {points.map((v, i) => {
        const out = (high !== null && v > high) || (low !== null && v < low);
        return (
          <Circle key={i} cx={x(i)} cy={y(v)} r={5} fill={out ? colors.warn : colors.primary} stroke="#fff" strokeWidth={2} />
        );
      })}
      {points.map((v, i) => (
        <SvgText key={`v${i}`} x={x(i)} y={y(v) - 10} fontSize={11} fontWeight="600" fill={colors.text} textAnchor="middle">
          {String(v)}
        </SvgText>
      ))}
      {labels.map((l, i) => (
        <SvgText key={`l${i}`} x={x(i)} y={height - 8} fontSize={10} fill={colors.muted} textAnchor="middle">
          {l}
        </SvgText>
      ))}
    </Svg>
  );
}
