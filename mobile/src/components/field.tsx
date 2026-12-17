import type { Ref } from 'react';
import { TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { useI18n } from '@/i18n';
import { makeStyles, moneyFont, radius, spacing, textStyle, useColors } from '@/theme';

import { ThemedText } from './themed-text';

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  hint?: string;
  error?: string | null;
  /** For the amount, the number that matters most on the screen. */
  large?: boolean;
  ref?: Ref<TextInputInstance>;
};

export function Field({ label, hint, error, large = false, ...input }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const { language } = useI18n();
  return (
    <View style={styles.field}>
      <ThemedText variant="bodyStrong">{label}</ThemedText>
      <TextInput
        aria-label={label}
        placeholderTextColor={colors.unclear}
        style={[
          textStyle(large ? 'title' : 'body', language, colors),
          large && { fontFamily: moneyFont },
          styles.input,
          error ? styles.inputWrong : null,
        ]}
        {...input}
      />
      {error ? (
        <ThemedText variant="small" role="alert" style={styles.error}>
          {error}
        </ThemedText>
      ) : hint ? (
        <ThemedText variant="small">{hint}</ThemedText>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  field: { gap: spacing.xs },
  input: {
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.edge,
    borderRadius: radius.sm,
    backgroundColor: colors.paper,
  },
  inputWrong: { borderColor: colors.disputed, borderWidth: 2 },
  error: { color: colors.disputed },
}));
