import { StyleSheet, View } from 'react-native';

import { radius, useColors, type Colors } from '@/theme';

import { ThemedText } from './themed-text';

const tones = {
  good: ['digital', 'onBrand'],
  fair: ['yellowDeep', 'ink'],
  weak: ['paper', 'disputed'],
  soft: ['greenSoft', 'onGreenSoft'],
} as const satisfies Record<string, [keyof Colors, keyof Colors]>;

/** A word or two about the state of something. */
export function Pill({ tone, children }: { tone: keyof typeof tones; children: string }) {
  const colors = useColors();
  const [box, words] = tones[tone];
  return (
    <View style={[styles.pill, { backgroundColor: colors[box] }]}>
      <ThemedText variant="small" style={{ color: colors[words] }}>
        {children}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
});
