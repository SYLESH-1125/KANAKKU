import { StyleSheet } from 'react-native';

import { moneyFont } from '@/theme';
import { formatMoney } from '@/utils/money';

import { ThemedText } from './themed-text';

type Props = Omit<React.ComponentProps<typeof ThemedText>, 'children' | 'language'> & {
  paise: number;
  sign?: '+' | '−';
};

/**
 * An amount on the screen. Always set in Inter, in every language: the Tamil font draws
 * small old-style digits, which makes money hard to read. An amount is never broken across lines or cut short: people
 * would misread it. A long one is drawn smaller instead.
 */
export function Money({ paise, sign, variant = 'bodyStrong', style, ...props }: Props) {
  const text = `${sign ?? ''}${formatMoney(paise)}`;
  const size = variant === 'figure' && text.length > 12 ? 'title' : variant;
  return (
    <ThemedText
      language="en"
      variant={size}
      numberOfLines={1}
      adjustsFontSizeToFit
      style={[styles.amount, style]}
      {...props}>
      {text}
    </ThemedText>
  );
}

const styles = StyleSheet.create({ amount: { flexShrink: 0, fontFamily: moneyFont, fontVariant: ['tabular-nums'] } });
