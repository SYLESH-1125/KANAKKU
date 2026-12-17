import { Pressable, View } from 'react-native';

import { makeStyles, radius, spacing, useColors } from '@/theme';

import { Grain } from './grain';
import { Chevron, Icon, type IconName } from './icon';
import { ThemedText } from './themed-text';

type Props = {
  icon: IconName;
  title: string;
  hint: string;
  /** The one main action of a screen. */
  main?: boolean;
  onPress: () => void;
};

/** Something the worker can do, big enough to explain itself. */
export function ActionCard({ icon, title, hint, main = false, onPress }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const text = main ? { color: colors.onBrand } : null;
  return (
    <Pressable
      role="button"
      aria-label={title}
      onPress={onPress}
      style={({ pressed }) => [styles.card, main && styles.main, pressed && styles.pressed]}>
      <Grain />
      <View style={main && styles.badge}>
        <Icon name={icon} size={40} />
      </View>
      <View style={styles.words}>
        <ThemedText variant="bodyStrong" style={[styles.title, text]}>
          {title}
        </ThemedText>
        <ThemedText variant="small" style={text}>
          {hint}
        </ThemedText>
      </View>
      <View style={[styles.arrow, main && styles.arrowMain]}>
        <Chevron color={colors.brand} />
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
  },
  main: { paddingVertical: spacing.lg, backgroundColor: colors.brand },
  badge: { padding: spacing.sm, borderRadius: radius.sm, backgroundColor: colors.paper },
  pressed: { opacity: 0.85 },
  words: { flex: 1 },
  title: { fontSize: 18 },
  arrow: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: colors.brandSoft,
  },
  arrowMain: { backgroundColor: colors.paper },
}));
