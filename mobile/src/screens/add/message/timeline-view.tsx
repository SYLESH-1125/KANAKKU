import { Pressable, View } from 'react-native';

import { Card } from '@/components/card';
import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';
import { formatMoney } from '@/utils/money';

import type { Timeline, TimelineItem } from './timeline';

type Props = { timeline: Timeline; onOpen: (item: TimelineItem) => void };

/** Payments read from pasted messages, by day. Each waits for the worker to check and save it. */
export function TimelineView({ timeline, onOpen }: Props) {
  const styles = useStyles();
  const { t, formatDay } = useI18n();
  const count = timeline.days.reduce((sum, { items }) => sum + items.length, 0);

  return (
    <View style={styles.list}>
      <ThemedText variant="title" role="heading">
        {t('smsTimeline')}
      </ThemedText>
      <Card>
        <ThemedText>
          {t('smsSummary')
            .replace('{n}', String(count))
            .replace('{in}', formatMoney(timeline.inPaise))
            .replace('{out}', formatMoney(timeline.outPaise))}
        </ThemedText>
        <ThemedText variant="bodyStrong" aria-live="polite">
          {timeline.waiting > 0
            ? t('smsWaiting').replace('{n}', String(timeline.waiting))
            : t('smsAllSaved')}
        </ThemedText>
        <ThemedText variant="small">{t('smsNotProof')}</ThemedText>
      </Card>

      {timeline.days.map(({ day, items }) => (
        <View key={day ?? 'none'} style={styles.day}>
          <ThemedText variant="heading" role="heading">
            {day ? formatDay(day) : t('smsNoDay')}
          </ThemedText>
          <Card style={styles.card}>
            {items.map((item) => (
              <Row key={item.key} item={item} onOpen={onOpen} />
            ))}
          </Card>
        </View>
      ))}

      {timeline.unreadable > 0 ? (
        <ThemedText variant="small">
          {t('smsUnreadable').replace('{n}', String(timeline.unreadable))}
        </ThemedText>
      ) : null}
    </View>
  );
}

function Row({ item, onOpen }: { item: TimelineItem; onOpen: (item: TimelineItem) => void }) {
  const styles = useStyles();
  const { t } = useI18n();
  const { payment, saved, relative } = item;
  const sign = payment.direction === 'IN' ? '+' : '−';
  const who = payment.name ?? t(payment.direction === 'IN' ? 'smsFromUnknown' : 'smsToUnknown');
  const state = saved ? t('smsSaved') : relative ? t('smsFamily') : t('smsNew');
  const details = [
    t(payment.paymentMethod),
    payment.reference && `${t('smsRef')} ${payment.reference.slice(-4)}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      role="button"
      aria-label={[who, `${sign}${formatMoney(payment.amountPaise)}`, state].join('. ')}
      onPress={() => onOpen(item)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, saved && styles.done]}>
      <View style={styles.words}>
        <ThemedText variant="bodyStrong" numberOfLines={1}>
          {who}
        </ThemedText>
        <ThemedText variant="small" numberOfLines={1}>
          {details}
        </ThemedText>
        <ThemedText variant="small" style={saved ? styles.savedText : styles.newText}>
          {state}
        </ThemedText>
      </View>
      <Money
        sign={sign}
        paise={payment.amountPaise}
        style={payment.direction === 'IN' ? styles.in : undefined}
      />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  list: { gap: spacing.md },
  day: { gap: spacing.xs },
  card: { paddingVertical: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingVertical: spacing.xs,
  },
  pressed: { opacity: 0.6 },
  done: { opacity: 0.7 },
  words: { flex: 1, minWidth: 0 },
  in: { color: colors.digital },
  newText: { color: colors.brand },
  savedText: { color: colors.inkSoft },
}));
