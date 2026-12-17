import { Image, StyleSheet, View } from 'react-native';

import { radius } from '@/theme';

/** The fine tooth of painted card, so a flat colour looks matte. Fills whatever it is placed in. */
export function Grain({ corner = radius.md }: { corner?: number }) {
  return (
    <View aria-hidden pointerEvents="none" style={[styles.fill, { borderRadius: corner }]}>
      <Image
        source={require('../../assets/texture/grain.png')}
        resizeMode="repeat"
        accessible={false}
        style={styles.grain}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Clips only the grain, so a character may lean out of the card.
  fill: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderCurve: 'continuous' },
  grain: { width: '100%', height: '100%' },
});
