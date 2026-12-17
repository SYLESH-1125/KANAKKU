import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useI18n } from '@/i18n';
import { makeStyles, radius, spacing } from '@/theme';
import type { Month } from '@/utils/dates';
import { formatMoney } from '@/utils/money';

import { ThemedText } from './themed-text';

const HEIGHT = 150;

export type FlowBar = {
  month: Month;
  paise: number;
  /** The month that is still running is neither finished nor estimated. */
  kind: 'flowPast' | 'flowSoFar' | 'flowFuture';
};

/** Months already earned in lime, estimates in blue. The chosen one says its amount above. */
export function FlowBars({ bars }: { bars: FlowBar[] }) {
  const styles = useStyles();
  const { t, formatMonth } = useI18n();
  const [picked, setPicked] = useState<Month | null>(null);
  const shown =
    bars.find(({ month }) => month === picked) ?? bars.find(({ kind }) => kind === 'flowFuture');
  const highest = Math.max(...bars.map(({ paise }) => paise), 1);

  return (
    <View style={styles.group}>
      {shown ? (
        <View aria-live="polite" style={styles.bubble}>
          <ThemedText variant="small" style={styles.bubbleText}>
            {[
              `${formatMonth(shown.month, 'long')}: ${formatMoney(shown.paise)}`,
              shown.kind === 'flowSoFar' ? ` (${t('flowSoFar')})` : '',
            ].join('')}
          </ThemedText>
        </View>
      ) : null}
      <View role="radiogroup" aria-label={t('flowTitle')} style={styles.chart}>
        {bars.map((bar) => (
          <Pressable
            key={bar.month}
            role="radio"
            aria-checked={bar === shown}
            aria-label={[
              formatMonth(bar.month, 'long'),
              t(bar.kind),
              formatMoney(bar.paise),
            ].join('. ')}
            onPress={() => setPicked(bar.month)}
            style={styles.slot}>
            <View style={styles.plot}>
              <View
                style={[
                  styles.bar,
                  bar.kind === 'flowFuture' ? styles.estimate : styles.past,
                  bar.kind === 'flowSoFar' && styles.soFar,
                  bar === shown && styles.chosen,
                  { height: Math.max(4, (bar.paise / highest) * HEIGHT) },
                ]}
              />
            </View>
            <ThemedText variant="small" numberOfLines={1} style={styles.name}>
              {formatMonth(bar.month, 'short')}
            </ThemedText>
          </Pressable>
        ))}
      </View>
      <View style={styles.legend}>
        <View style={[styles.swatch, styles.past]} />
        <ThemedText variant="small">{t('flowPast')}</ThemedText>
        <View style={[styles.swatch, styles.past, styles.soFar]} />
        <ThemedText variant="small">{t('flowSoFar')}</ThemedText>
        <View style={[styles.swatch, styles.estimate]} />
        <ThemedText variant="small">{t('flowFuture')}</ThemedText>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.sm },
  bubble: {
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.ink,
  },
  bubbleText: { color: colors.onBrand },
  chart: { flexDirection: 'row' },
  slot: { flex: 1, alignItems: 'center', gap: spacing.xs },
  plot: {
    height: HEIGHT + 8,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  bar: {
    width: '62%',
    maxWidth: 30,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    opacity: 0.72,
  },
  // The outline keeps the pale lime visible on white.
  past: { backgroundColor: colors.earned, borderWidth: 1, borderColor: colors.earnedEdge },
  estimate: { backgroundColor: colors.skyDeep, borderWidth: 1, borderColor: colors.brand },
  soFar: { borderStyle: 'dashed', backgroundColor: colors.lime },
  chosen: { opacity: 1 },
  name: { fontSize: 12, lineHeight: 18 },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  swatch: { width: 14, height: 14, borderRadius: 4 },
}));
