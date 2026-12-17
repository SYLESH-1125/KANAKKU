import { Pressable, ScrollView, View } from 'react-native';

import { makeStyles, radius, spacing, touchTarget } from '@/theme';

import { ThemedText } from './themed-text';

type Props<T extends string> = {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
};

/**
 * Switches what is shown on the screen. For questions in a form, use Choices. One row that scrolls
 * sideways to the edge of the screen when the words are long.
 */
export function Chips<T extends string>({ label, options, value, onChange }: Props<T>) {
  const styles = useStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.scroller}
      contentContainerStyle={styles.content}>
      <View role="radiogroup" aria-label={label} style={styles.row}>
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
                styles.chip,
                chosen && styles.chosen,
                pressed && styles.pressed,
              ]}>
              <ThemedText variant="small" style={chosen ? styles.chosenText : styles.text}>
                {option.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  scroller: { marginHorizontal: -spacing.md, flexGrow: 0 },
  content: { paddingHorizontal: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.paper,
  },
  chosen: { backgroundColor: colors.brand },
  pressed: { opacity: 0.8 },
  text: { color: colors.brand },
  chosenText: { color: colors.onBrand },
}));
