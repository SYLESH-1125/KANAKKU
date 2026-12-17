import { View } from 'react-native';

import { useI18n } from '@/i18n';
import { makeStyles, radius, spacing, useColors } from '@/theme';

import { Mark } from './icon';
import { ThemedText } from './themed-text';

/** A row of things to finish, joined by a line. */
export function StepsLine({ steps }: { steps: { label: string; done: boolean }[] }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View role="list" style={styles.row}>
      {steps.map(({ label, done }, n) => (
        <View
          key={label}
          role="listitem"
          accessible
          aria-label={`${label}, ${t(done ? 'stepDone' : 'stepOpen')}`}
          style={styles.step}>
          {n > 0 ? <View style={[styles.line, done && styles.lineDone]} /> : null}
          <View style={[styles.dot, done && styles.dotDone]}>
            {done ? <Mark name="tick" color={colors.onBrand} size={18} /> : null}
          </View>
          <ThemedText variant="small" style={styles.label}>
            {label}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const DOT = 32;

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: spacing.xs },
  line: {
    position: 'absolute',
    top: DOT / 2 - 2,
    // From the edge of the dot before to the edge of this one.
    left: '-50%',
    right: '50%',
    marginHorizontal: DOT / 2,
    height: 4,
    backgroundColor: colors.earned,
  },
  lineDone: { backgroundColor: colors.digital },
  dot: {
    width: DOT,
    height: DOT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    borderWidth: 3,
    borderColor: colors.earnedEdge,
    backgroundColor: colors.paper,
  },
  dotDone: { borderColor: colors.digital, backgroundColor: colors.digital },
  label: { color: colors.ink, textAlign: 'center' },
}));
