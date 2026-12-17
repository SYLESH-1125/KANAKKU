import { Pressable, View } from 'react-native';

import { useI18n } from '@/i18n';
import { makeStyles, radius, spacing, touchTarget } from '@/theme';

import { ThemedText } from './themed-text';

type Props = { label: string; value: string; onChange: () => void };

/** A detail already read from the receipt. It is shown as an answer, with a way to change it. */
export function KnownFact({ label, value, onChange }: Props) {
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <ThemedText variant="small">{label}</ThemedText>
        <ThemedText variant="bodyStrong">{value}</ThemedText>
        <ThemedText variant="small" style={styles.source}>
          {t('fromReceipt')}
        </ThemedText>
      </View>
      <Pressable
        role="button"
        aria-label={`${t('change')}: ${label}`}
        onPress={onChange}
        style={({ pressed }) => [styles.change, pressed && styles.pressed]}>
        <ThemedText variant="bodyStrong" style={styles.changeText}>
          {t('change')}
        </ThemedText>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, minWidth: 0, gap: 2 },
  source: { color: colors.brand },
  change: {
    minHeight: touchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.brandSoft,
  },
  changeText: { color: colors.brand },
  pressed: { opacity: 0.7 },
}));
