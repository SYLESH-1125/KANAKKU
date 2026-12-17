import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { makeStyles, radius, spacing } from '@/theme';

import { Grain } from './grain';

type Props = {
  tone?: 'plain' | 'lime' | 'yellow';
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** Things that belong together, on one piece of matte card. */
export function Card({ tone = 'plain', style, children }: Props) {
  const styles = useStyles();
  return (
    <View style={[styles.card, styles[tone], style]}>
      <Grain />
      {children}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderCurve: 'continuous',
  },
  plain: { backgroundColor: colors.surface },
  lime: { backgroundColor: colors.lime },
  yellow: { backgroundColor: colors.yellow },
}));
