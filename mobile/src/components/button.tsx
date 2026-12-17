import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { css, cubicBezier } from 'react-native-reanimated';

import { radius, spacing, useColors, type Colors } from '@/theme';

import { Chevron } from './icon';
import { ThemedText } from './themed-text';

const variants = (colors: Colors) =>
  ({
    primary: { box: { backgroundColor: colors.brand }, text: colors.onBrand },
    // The one step out of the welcome screen.
    dark: { box: { backgroundColor: colors.ink }, text: colors.onBrand },
    secondary: { box: { backgroundColor: colors.brandSoft }, text: colors.brand },
    quiet: { box: { backgroundColor: 'transparent' }, text: colors.brand },
    danger: { box: { backgroundColor: 'transparent' }, text: colors.disputed },
  }) as const;

type Props = {
  title: string;
  /** What a screen reader says, when the title alone could be any of several buttons. */
  label?: string;
  onPress: () => void;
  variant?: keyof ReturnType<typeof variants>;
  loading?: boolean;
  disabled?: boolean;
  /** Points onward, when the button starts something. */
  arrow?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  title,
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  arrow = false,
  style,
}: Props) {
  const [pressed, setPressed] = useState(false);
  const inactive = disabled || loading;
  const { box, text } = variants(useColors())[variant];
  return (
    <Pressable
      role="button"
      aria-label={label ?? title}
      aria-disabled={inactive}
      aria-busy={loading}
      disabled={inactive}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      pressRetentionOffset={spacing.md}
      style={style}>
      <Animated.View
        style={[styles.button, motion.press, box, pressed && motion.pressed, disabled && styles.disabled]}>
        {loading ? (
          <ActivityIndicator color={text} />
        ) : (
          <>
            <ThemedText variant="bodyStrong" style={[styles.label, { color: text }]}>
              {title}
            </ThemedText>
            {arrow ? <Chevron color={text} /> : null}
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 56,
    // Buttons side by side stay the same height when one label needs two lines.
    flexGrow: 1,
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
  },
  disabled: { opacity: 0.45 },
  label: { textAlign: 'center', flexShrink: 1 },
});

const motion = css.create({
  press: {
    transform: [{ scale: 1 }],
    transitionProperty: 'transform',
    transitionDuration: '120ms',
    transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
  },
  pressed: { transform: [{ scale: 0.97 }] },
});
