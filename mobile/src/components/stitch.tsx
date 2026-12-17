import type { ReactNode } from 'react';
import Svg, { Line, Path } from 'react-native-svg';

import { useColors, type Colors } from '@/theme';

/**
 * KANAKKU's way of showing proof: the thread that ties a record to the timeline.
 * Each evidence status has its own stitch shape, so it can be read without seeing colour.
 */
export type EvidenceStatus =
  | 'WORKER_DECLARED'
  | 'CUSTOMER_CORROBORATED'
  | 'DIGITALLY_RECORDED'
  | 'FIELD_CORROBORATED'
  | 'DISPUTED'
  | 'INSUFFICIENT_EVIDENCE';

const WIDTH = 24;
const CENTRE = WIDTH / 2;

export function Stitch({ status, height = 56 }: { status: EvidenceStatus; height?: number }) {
  const colors = useColors();
  return (
    // Hidden from screen readers: the label beside it says the same thing.
    <Svg width={WIDTH} height={height} aria-hidden>
      {drawings[status](height, colors)}
    </Svg>
  );
}

const drawings: Record<EvidenceStatus, (height: number, colors: Colors) => ReactNode> = {
  // Loose hand stitch
  WORKER_DECLARED: (h, colors) => (
    <Path d={`M${CENTRE} 3V${h}`} stroke={colors.declared} strokeWidth={4} strokeDasharray="7 10" strokeLinecap="round" />
  ),
  // Cross stitch: two people
  CUSTOMER_CORROBORATED: (h, colors) => (
    <Path d={crosses(h)} stroke={colors.customer} strokeWidth={3} strokeLinecap="round" />
  ),
  // Continuous machine stitch
  DIGITALLY_RECORDED: (h, colors) => (
    <Line x1={CENTRE} x2={CENTRE} y1={0} y2={h} stroke={colors.digital} strokeWidth={5} />
  ),
  // Double seam
  FIELD_CORROBORATED: (h, colors) => (
    <Path d={`M${CENTRE - 5} 0V${h}M${CENTRE + 5} 0V${h}`} stroke={colors.field} strokeWidth={3.5} />
  ),
  // Torn thread
  DISPUTED: (h, colors) => (
    <Path
      d={`M${CENTRE} 0V${h * 0.32}L${CENTRE - 7} ${h * 0.42}M${CENTRE + 7} ${h * 0.58}L${CENTRE} ${h * 0.68}V${h}`}
      stroke={colors.disputed}
      strokeWidth={4}
      fill="none"
      strokeLinecap="round"
    />
  ),
  // Needle holes with no thread yet
  INSUFFICIENT_EVIDENCE: (h, colors) => (
    <Path d={`M${CENTRE} 3V${h}`} stroke={colors.unclear} strokeWidth={4} strokeDasharray="0.1 11" strokeLinecap="round" />
  ),
};

function crosses(height: number): string {
  const size = 10;
  const step = 14;
  // Leaves room for the rounded ends, so the first and last cross are never cut off.
  const room = height - size - 4;
  const count = Math.max(1, Math.floor(room / step) + 1);
  const top = (height - ((count - 1) * step + size)) / 2;
  const left = CENTRE - size / 2;
  return Array.from({ length: count }, (_, i) => {
    const y = top + i * step;
    return `M${left} ${y}l${size} ${size}M${left + size} ${y}l${-size} ${size}`;
  }).join('');
}
