import { View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { useColors, type Colors } from '@/theme';

import { markShapes, shapes } from './icon-shapes';

export type IconName = keyof typeof shapes;

/** Most icons are printed in the app's own colour. These say something with theirs. */
const prints: Partial<Record<IconName, keyof Colors>> = {
  moneyIn: 'green',
  cash: 'green',
  moneyOut: 'red',
  bulb: 'yellowDeep',
  trophy: 'yellowDeep',
  medal: 'yellowDeep',
  work: 'yellowDeep',
};

/**
 * Printed in two flat colours, the second a little out of line, like the cover of a receipt book.
 * Always beside words, so hidden from readers.
 */
export function Icon({ name, size = 34 }: { name: IconName; size?: number }) {
  const colors = useColors();
  const { line, fill } = shapes[name];
  return (
    <View aria-hidden>
      <Svg width={size} height={size} viewBox="0 0 25.5 25.5">
        <G x={1.4} y={1.4}>
          <Path d={fill} fill={colors[prints[name] ?? 'skyDeep']} />
        </G>
        <Path d={line} fill={colors.ink} />
      </Svg>
    </View>
  );
}

type MarkProps = { name: keyof typeof markShapes; color: string; size?: number };

/** A one-colour drawing for inside a button. */
export function Mark({ name, color, size = 24 }: MarkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path d={markShapes[name]} fill={color} />
    </Svg>
  );
}

/** Says that tapping opens another screen. */
export const Chevron = ({ color }: { color: string }) => <Mark name="chevron" color={color} />;
