import { Pressable, View } from 'react-native';

import { makeStyles, radius, touchTarget, useColors } from '@/theme';

import { Mark } from './icon';

type Props = {
  mark: 'back' | 'bell' | 'send';
  label: string;
  onPress: () => void;
  /** A dot that says something is waiting. The label must say it too. */
  dot?: boolean;
  /** Filled with the app's colour. */
  main?: boolean;
  disabled?: boolean;
};

export function RoundButton({ mark, label, onPress, dot, main, disabled }: Props) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        main && styles.main,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <Mark name={mark} color={main ? colors.onBrand : colors.ink} />
      {dot ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  button: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: colors.surface,
  },
  main: { backgroundColor: colors.brand },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.45 },
  dot: {
    position: 'absolute',
    top: 11,
    right: 13,
    width: 11,
    height: 11,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.disputed,
  },
}));
