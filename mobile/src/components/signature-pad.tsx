import { useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedProps, useSharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { useI18n } from '@/i18n';
import { makeStyles, radius, spacing, useColors } from '@/theme';
import type { Signature } from '@/utils/signature';

import { Button } from './button';
import { ThemedText } from './themed-text';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const HEIGHT = 160;
/** Far more than any signature needs. Stops a long scribble from filling the record book. */
const MAX_LENGTH = 20_000;

export function SignaturePad({ onChange }: { onChange: (signature: Signature | null) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  const [width, setWidth] = useState(0);
  const [signed, setSigned] = useState(false);
  const path = useSharedValue('');

  function finishLine(drawn: string) {
    setSigned(true);
    onChange({ width, height: HEIGHT, path: drawn });
  }

  function clear() {
    path.set('');
    setSigned(false);
    onChange(null);
  }

  const draw = Gesture.Pan()
    .minDistance(0)
    .maxPointers(1)
    .onBegin(({ x, y }) => {
      const point = `${x.toFixed(1)} ${y.toFixed(1)}`;
      path.set((line) => (line.length < MAX_LENGTH ? `${line}M${point}L${point}` : line));
    })
    .onUpdate(({ x, y }) => {
      path.set((line) =>
        line.length < MAX_LENGTH ? `${line}L${x.toFixed(1)} ${y.toFixed(1)}` : line
      );
    })
    .onFinalize(() => {
      scheduleOnRN(finishLine, path.get());
    });

  const line = useAnimatedProps(() => ({ d: path.get() || 'M0 0' }));

  return (
    <View style={styles.group}>
      <ThemedText variant="bodyStrong">{t('signHere')}</ThemedText>
      <GestureDetector gesture={draw}>
        <View
          aria-label={t('signHere')}
          style={styles.pad}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
          <Svg width="100%" height={HEIGHT} aria-hidden>
            <AnimatedPath
              animatedProps={line}
              stroke={colors.ink}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </View>
      </GestureDetector>
      {signed ? <Button variant="quiet" title={t('clear')} onPress={clear} /> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.sm },
  pad: {
    height: HEIGHT,
    overflow: 'hidden',
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.unclear,
    borderStyle: 'dashed',
    backgroundColor: colors.paper,
  },
}));
