import { Text, type TextProps } from 'react-native';

import { useI18n, type Language } from '@/i18n';
import { textStyle, type TextVariant, useColors } from '@/theme';

type Props = TextProps & {
  variant?: TextVariant;
  /** Set when the text is not in the app's current language. */
  language?: Language;
};

export function ThemedText({ variant = 'body', language, style, ...props }: Props) {
  const colors = useColors();
  const { language: current } = useI18n();
  return <Text style={[textStyle(variant, language ?? current, colors), style]} {...props} />;
}
