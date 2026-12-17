import { StyleSheet, View } from 'react-native';

import type { Language } from '@/i18n';
import { spacing } from '@/theme';

import { ThemedText } from './themed-text';

type Props = {
  label: string;
  value: string;
  /** "en" for codes and phone numbers, whose digits are clearer in the English fonts. */
  language?: Language;
};

/** One fact about a record: what it is, then its value. */
export function Detail({ label, value, language }: Props) {
  return (
    <View style={styles.detail}>
      <ThemedText variant="small">{label}</ThemedText>
      <ThemedText variant="bodyStrong" language={language} selectable>
        {value}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  detail: {
    paddingVertical: spacing.xs,
  },
});
