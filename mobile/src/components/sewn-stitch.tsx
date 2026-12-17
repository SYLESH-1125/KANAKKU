import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Stitch, type EvidenceStatus } from './stitch';

const SEWING = {
  duration: 900,
  easing: Easing.bezier(0.77, 0, 0.175, 1),
  reduceMotion: ReduceMotion.System,
};

/** The stitch being sewn from top to bottom, for the moment a customer agrees. */
export function SewnStitch({ status, height }: { status: EvidenceStatus; height: number }) {
  const unsewn = useSharedValue(height);

  useEffect(() => {
    unsewn.set(withTiming(0, SEWING));
  }, [unsewn]);

  // Two opposite slides uncover the thread without it appearing to move.
  const window = useAnimatedStyle(() => ({ transform: [{ translateY: -unsewn.get() }] }));
  const thread = useAnimatedStyle(() => ({ transform: [{ translateY: unsewn.get() }] }));

  return (
    <View style={styles.clip}>
      <Animated.View style={[styles.clip, window]}>
        <Animated.View style={thread}>
          <Stitch status={status} height={height} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
