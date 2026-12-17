import type { TextStyle } from 'react-native';

import type { Colors } from './colors';

/**
 * Poppins for the name and headings, Manrope for subheadings, Inter for reading and for money.
 * None of them has Tamil letters, and only Poppins has Hindi ones, so those two languages keep
 * Mukta Malar and Mukta where a font would leave gaps.
 */
const families = {
  latin: {
    brand: 'Poppins_800ExtraBold',
    heading: 'Poppins_600SemiBold',
    subheading: 'Manrope_600SemiBold',
    body: 'Inter_400Regular',
  },
  hindi: {
    brand: 'Poppins_800ExtraBold',
    heading: 'Poppins_600SemiBold',
    subheading: 'Mukta_600SemiBold',
    body: 'Mukta_400Regular',
  },
  tamil: {
    brand: 'MuktaMalar_700Bold',
    heading: 'MuktaMalar_700Bold',
    subheading: 'MuktaMalar_600SemiBold',
    body: 'MuktaMalar_400Regular',
  },
} as const;

/** Every amount of money, in every language. */
export const moneyFont = 'Inter_500Medium';

// Tamil and Hindi letters rise and drop further than English ones, so lines are kept tall.
const sizes = {
  brand: { fontSize: 46, lineHeight: 64, role: 'brand', color: 'ink' },
  figure: { fontSize: 38, lineHeight: 54, role: 'heading', color: 'ink' },
  title: { fontSize: 26, lineHeight: 40, role: 'heading', color: 'ink' },
  heading: { fontSize: 19, lineHeight: 30, role: 'heading', color: 'ink' },
  body: { fontSize: 16, lineHeight: 26, role: 'body', color: 'ink' },
  bodyStrong: { fontSize: 16, lineHeight: 26, role: 'subheading', color: 'ink' },
  small: { fontSize: 14, lineHeight: 22, role: 'body', color: 'inkSoft' },
} as const;

export type TextVariant = keyof typeof sizes;
export type FontScript = keyof typeof families;
export type FontRole = keyof (typeof families)['latin'];

/** The set of fonts that can draw a language. */
export const scriptOf = (language: string): FontScript =>
  language === 'ta' ? 'tamil' : language === 'hi' ? 'hindi' : 'latin';

export const fontFamily = (language: string, role: FontRole) => families[scriptOf(language)][role];

export function textStyle(variant: TextVariant, language: string, colors: Colors): TextStyle {
  const { role, color, ...rest } = sizes[variant];
  return { ...rest, color: colors[color], fontFamily: fontFamily(language, role) };
}
