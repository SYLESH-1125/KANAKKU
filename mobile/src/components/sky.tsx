import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useColors } from '@/theme';

/** The sky at the top of a screen, fading into the page. */
export function Sky() {
  const colors = useColors();
  const id = useId();
  return (
    <View aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.sky} />
            <Stop offset="1" stopColor={colors.background} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** The bank of cloud along the bottom of the welcome screen. */
export function Clouds() {
  const { paper } = useColors();
  return (
    <View aria-hidden pointerEvents="none" style={styles.clouds}>
      <Svg width="100%" height="100%" viewBox="0 0 400 180" preserveAspectRatio="none">
        <Ellipse cx={30} cy={120} rx={120} ry={70} fill={paper} opacity={0.7} />
        <Ellipse cx={380} cy={100} rx={130} ry={80} fill={paper} opacity={0.7} />
        <Ellipse cx={200} cy={170} rx={190} ry={70} fill={paper} />
        <Ellipse cx={20} cy={170} rx={120} ry={60} fill={paper} />
        <Ellipse cx={390} cy={165} rx={120} ry={70} fill={paper} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  clouds: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 200 },
});
