import { Pressable, View } from 'react-native';

import { makeStyles, radius, spacing, touchTarget } from '@/theme';

import { ThemedText } from './themed-text';

type Props<T extends string> = {
  label: string;
  hint?: string;
  options: { value: T; label: string }[];
  /** Nothing is chosen yet when null. */
  value: T | null;
  error?: string | null;
  onChange: (value: T) => void;
};

/** Pick one from a short list, all visible at once. */
export function Choices<T extends string>({ label, hint, options, value, error, onChange }: Props<T>) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <ThemedText variant="bodyStrong">{label}</ThemedText>
      <View role="radiogroup" aria-label={label} style={styles.options}>
        {options.map((option) => {
          const chosen = option.value === value;
          return (
            <Pressable
              key={option.value}
              role="radio"
              aria-label={option.label}
              aria-checked={chosen}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                styles.option,
                chosen && styles.chosen,
                pressed && styles.pressed,
              ]}>
              <ThemedText variant={chosen ? 'bodyStrong' : 'body'} style={chosen && styles.chosenText}>
                {option.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      {error ? (
        <ThemedText variant="small" style={styles.error}>
          {error}
        </ThemedText>
      ) : null}
      {hint ? <ThemedText variant="small">{hint}</ThemedText> : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.sm },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  chosen: { backgroundColor: colors.brand, borderColor: colors.brand },
  chosenText: { color: colors.onBrand },
  pressed: { opacity: 0.8 },
  error: { color: colors.disputed },
}));
