import { Pressable } from 'react-native';

import { makeStyles, radius, spacing } from '@/theme';

import { Grain } from './grain';
import { Icon, type IconName } from './icon';
import { ThemedText } from './themed-text';

type Props = {
  icon: IconName;
  /** One or two words under the icon. */
  title: string;
  /** The full name, for screen readers, when the short one is not enough. */
  label?: string;
  onPress: () => void;
};

/** A small square that opens something. Tiles sit side by side in a row. */
export function Tile({ icon, title, label = title, onPress }: Props) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={label}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      <Grain />
      <Icon name={icon} size={38} />
      <ThemedText variant="small" numberOfLines={2} style={styles.title}>
        {title}
      </ThemedText>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  tile: {
    flex: 1,
    minHeight: 104,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.brandSoft },
  title: { color: colors.ink, textAlign: 'center' },
}));
