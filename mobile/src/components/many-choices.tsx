import { Pressable, View } from 'react-native';

import { makeStyles, radius, spacing } from '@/theme';

import { ThemedText } from './themed-text';

type Props<T extends string> = {
  label: string;
  options: { value: T; label: string }[];
  value: readonly T[];
  onChange: (value: T[]) => void;
};

/** Pick any number from a list. Each row is one large tick box. */
export function ManyChoices<T extends string>({ label, options, value, onChange }: Props<T>) {
  const styles = useStyles();
  return (
    <View role="group" aria-label={label} style={styles.list}>
      {options.map((option) => {
        const chosen = value.includes(option.value);
        return (
          <Pressable
            key={option.value}
            role="checkbox"
            aria-label={option.label}
            aria-checked={chosen}
            onPress={() =>
              onChange(
                chosen ? value.filter((one) => one !== option.value) : [...value, option.value]
              )
            }
            style={({ pressed }) => [
              styles.row,
              chosen && styles.chosen,
              pressed && styles.pressed,
            ]}>
            <View style={[styles.box, chosen && styles.boxChosen]}>
              {chosen ? <View style={styles.tick} /> : null}
            </View>
            <ThemedText variant={chosen ? 'bodyStrong' : 'body'} style={styles.words}>
              {option.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  list: { gap: spacing.sm },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  chosen: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  pressed: { opacity: 0.8 },
  box: {
    width: 24,
    height: 24,
    borderRadius: radius.sm / 2,
    borderWidth: 2,
    borderColor: colors.inkSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChosen: { borderColor: colors.brand, backgroundColor: colors.brand },
  // A tick drawn from two sides of a small box.
  tick: {
    width: 7,
    height: 13,
    marginTop: -3,
    borderRightWidth: 2.5,
    borderBottomWidth: 2.5,
    borderColor: colors.onBrand,
    transform: [{ rotate: '45deg' }],
  },
  words: { flex: 1 },
}));
