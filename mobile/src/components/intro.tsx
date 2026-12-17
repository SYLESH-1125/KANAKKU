import { useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';

import { Logo, useLogoColors } from './logo';
import { ThemedText } from './themed-text';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const MARK = 76;
/** When each part arrives, and when the whole thing leaves, in milliseconds. */
const at = { word: 560, line: 1080, leave: 2500, gone: 2800 };

/** Plays once each time the app opens: the K, then the rest of the name, then the tagline. */
export function Intro() {
  const styles = useStyles();
  const logoColors = useLogoColors();
  const { t } = useI18n();
  const still = useReducedMotion();
  const [shown, setShown] = useState(true);
  // Shrinks the name to fit a narrow screen. Measured once it is laid out.
  const { width } = useWindowDimensions();
  const [natural, setNatural] = useState(0);
  const fit = natural > 0 ? Math.min(1, (Math.min(width, 460) - spacing.xl * 2) / natural) : 1;

  const mark = useSharedValue(still ? 1 : 0);
  const word = useSharedValue(still ? 1 : 0);
  // How far the K sits from the middle of the screen once the name is complete.
  const centre = useSharedValue(0);
  const line = useSharedValue(still ? 1 : 0);
  const page = useSharedValue(1);

  useEffect(() => {
    const quick = still ? 0.5 : 1;
    if (!still) {
      mark.set(withSpring(1, { duration: 520, dampingRatio: 0.55 }));
      word.set(withDelay(at.word, withTiming(1, { duration: 520, easing: EASE_OUT })));
      line.set(withDelay(at.line, withTiming(1, { duration: 380, easing: EASE_OUT })));
    }
    page.set(withDelay(at.leave * quick, withTiming(0, { duration: 280 })));
    const end = setTimeout(() => setShown(false), at.gone * quick);
    return () => clearTimeout(end);
  }, [still, mark, word, line, page]);

  const pageStyle = useAnimatedStyle(() => ({ opacity: page.get() }));
  const markStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, mark.get() * 2),
    // It pops up in the middle, then moves left to make room for the rest of the name.
    transform: [
      { translateX: (1 - word.get()) * centre.get() },
      { scale: 0.55 + mark.get() * 0.45 },
    ],
  }));
  // The letters slide out from behind the K, so they seem to come from it.
  const wordStyle = useAnimatedStyle(() => ({
    opacity: word.get(),
    transform: [{ translateX: (word.get() - 1) * 60 }],
  }));
  const lineStyle = useAnimatedStyle(() => ({
    opacity: line.get(),
    transform: [{ scaleX: line.get() }],
  }));
  const taglineStyle = useAnimatedStyle(() => ({
    opacity: line.get(),
    transform: [{ translateY: (1 - line.get()) * 8 }],
  }));
  const sparksStyle = useAnimatedStyle(() => ({
    opacity: line.get(),
    transform: [{ scale: 0.6 + line.get() * 0.4 }],
  }));

  if (!shown) return null;
  return (
    <Animated.View style={[styles.page, pageStyle]}>
      <Pressable
        role="button"
        aria-label={`KANAKKU, ${t('logoTagline')}`}
        onPress={() => setShown(false)}
        style={styles.middle}>
        <View
          style={[styles.brand, { transform: [{ scale: fit }] }]}
          onLayout={({ nativeEvent }) => {
            setNatural(nativeEvent.layout.width + 30);
            centre.set((nativeEvent.layout.width - MARK) / 2);
          }}>
          <View style={styles.row}>
            <View style={styles.clip}>
              <Animated.View style={wordStyle}>
                <ThemedText language="en" style={styles.word}>
                  ANAKKU
                </ThemedText>
              </Animated.View>
            </View>
            {/* Drawn after the letters, so they come out from behind it. */}
            <Animated.View style={[styles.mark, markStyle]}>
              <Logo size={MARK} />
            </Animated.View>
            <Animated.View style={[styles.sparks, sparksStyle]}>
              <Svg width={30} height={30} viewBox="0 0 30 30">
                <Path
                  d="M14 3l1 9M4 10l6 6M25 8l-7 7"
                  stroke={logoColors.gold}
                  strokeWidth={3.5}
                  strokeLinecap="round"
                />
              </Svg>
            </Animated.View>
          </View>
          <Animated.View style={[styles.line, lineStyle]} />
        </View>
        <Animated.View style={taglineStyle}>
          <ThemedText variant="bodyStrong" style={styles.tagline}>
            {t('logoTagline')}
          </ThemedText>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  page: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    backgroundColor: colors.background,
  },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  brand: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'flex-end', paddingLeft: MARK - 4 },
  mark: { position: 'absolute', left: 0, bottom: 0 },
  clip: { overflow: 'hidden', paddingLeft: 4 },
  word: {
    fontFamily: 'Poppins_600SemiBold',
    fontSize: 46,
    lineHeight: 56,
    letterSpacing: 3,
    color: colors.brand,
    marginBottom: -6,
  },
  sparks: { position: 'absolute', right: -24, top: -18 },
  line: {
    height: 4,
    marginLeft: MARK * 0.6,
    borderRadius: 4,
    backgroundColor: colors.yellowDeep,
    transformOrigin: 'left',
  },
  tagline: { color: colors.ink, letterSpacing: 1 },
}));
