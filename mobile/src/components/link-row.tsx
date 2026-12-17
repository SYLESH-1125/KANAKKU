import { Pressable, View } from 'react-native';

import { makeStyles, spacing, useColors } from '@/theme';

import { Chevron, Icon, type IconName } from './icon';
import { ThemedText } from './themed-text';

type Props = { icon?: IconName; title: string; value?: string; onPress: () => void };

/** A row that opens another screen. */
export function LinkRow({ icon, title, value, onPress }: Props) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={value ? `${title}. ${value}` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {icon ? <Icon name={icon} size={32} /> : null}
      <View style={styles.words}>
        <ThemedText variant="bodyStrong">{title}</ThemedText>
        {value ? <ThemedText variant="small">{value}</ThemedText> : null}
      </View>
      <Chevron color={colors.unclear} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingRight: spacing.xs,
  },
  pressed: { backgroundColor: colors.brandSoft },
  words: { flex: 1 },
}));
