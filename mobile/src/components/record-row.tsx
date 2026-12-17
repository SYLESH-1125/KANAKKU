import { useRouter } from 'expo-router';
import { memo, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { MoneyRecord } from '@/db/records';
import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';
import { evidenceLabel } from '@/utils/evidence';
import { formatMoney } from '@/utils/money';

import { Money } from './money';
import { Stitch } from './stitch';
import { ThemedText } from './themed-text';

/** A record on the timeline, tied to it by the stitch of its proof. */
export const RecordRow = memo(function RecordRow({ record }: { record: MoneyRecord }) {
  const styles = useStyles();
  const { t } = useI18n();
  const router = useRouter();
  // The thread runs the full height of the row, which grows with the phone's text size.
  const [height, setHeight] = useState(0);
  const sign = record.direction === 'IN' ? '+' : '−';
  const amount = `${sign}${formatMoney(record.amountPaise)}`;
  const proof = t(record.cancelled ? 'cancelled' : evidenceLabel(record.evidenceStatus));
  const paid = [
    t(record.paymentMethod),
    record.customerName,
    t(
      record.source === 'RECEIPT'
        ? 'receiptTitle'
        : record.source === 'WHATSAPP'
          ? 'whatsappTitle'
          : record.source
    ),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      role="button"
      aria-label={[record.description, amount, proof, paid].join('. ')}
      onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: record.id } })}
      onLayout={(event) => setHeight(Math.round(event.nativeEvent.layout.height))}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={[styles.thread, record.cancelled && styles.faded]}>
        {height > 0 ? <Stitch status={record.evidenceStatus} height={height} /> : null}
      </View>
      <View style={styles.words}>
        <View style={styles.main}>
          <ThemedText variant="bodyStrong" numberOfLines={2} style={styles.description}>
            {record.description}
          </ThemedText>
          <Money sign={sign} paise={record.amountPaise} style={record.cancelled && styles.struck} />
        </View>
        <ThemedText variant="small">{proof}</ThemedText>
        <ThemedText variant="small" numberOfLines={1}>
          {paid}
        </ThemedText>
      </View>
    </Pressable>
  );
});

const useStyles = makeStyles((colors) => ({
  row: { minHeight: 96, justifyContent: 'center', paddingLeft: 40, paddingRight: spacing.xs },
  pressed: { backgroundColor: colors.brandSoft },
  thread: { position: 'absolute', left: 0, top: 0 },
  faded: { opacity: 0.35 },
  words: { paddingVertical: spacing.sm },
  main: { flexDirection: 'row', gap: spacing.md },
  description: { flex: 1 },
  struck: { textDecorationLine: 'line-through', color: colors.inkSoft },
}));
