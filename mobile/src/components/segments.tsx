import { Pressable, View } from 'react-native';

import { makeStyles, radius, spacing, touchTarget } from '@/theme';

import { ThemedText } from './themed-text';

type Props<T extends string> = {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

/** Two or three views of the same thing, side by side in one white bar. */
export function Segments<T extends string>({ label, options, value, onChange }: Props<T>) {
  const styles = useStyles();
  return (
    <View role="radiogroup" aria-label={label} style={styles.bar}>
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={option.value}
            role="radio"
            aria-label={option.label}
            aria-checked={chosen}
            onPress={() => onChange(option.value)}
            style={[styles.part, chosen && styles.chosen]}>
            <ThemedText variant="small" style={[styles.text, chosen && styles.chosenText]}>
              {option.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    flexDirection: 'row',
    padding: spacing.xs,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  part: {
    flex: 1,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    borderRadius: radius.lg - spacing.xs,
  },
  chosen: { backgroundColor: colors.brand },
  text: { color: colors.ink, textAlign: 'center' },
  chosenText: { color: colors.onBrand },
}));
