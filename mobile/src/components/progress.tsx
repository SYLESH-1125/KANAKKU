import { View } from 'react-native';

import { makeStyles, radius } from '@/theme';

/** How far along something is. The words beside it say the same thing. */
export function Progress({ percent, label }: { percent: number; label: string }) {
  const styles = useStyles();
  return (
    <View
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      style={styles.track}>
      <View style={[styles.fill, { width: `${percent}%` }]} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  track: {
    height: 10,
    borderRadius: radius.full,
    backgroundColor: colors.line,
    overflow: 'hidden',
  },
  fill: { height: 10, borderRadius: radius.full, backgroundColor: colors.brand },
}));
