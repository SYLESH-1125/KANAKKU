import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { MonthIncome } from '@/db/insights';
import { useI18n, type MessageKey } from '@/i18n';
import { makeStyles, radius, spacing, useColors, type Colors } from '@/theme';

import { Money } from './money';
import { ThemedText } from './themed-text';

const HEIGHT = 140;

/** From the baseline up: the best proven money first. */
const parts = [
  { key: 'digital', color: 'digital', label: 'proofDigital' },
  { key: 'corroborated', color: 'customer', label: 'proofCustomer' },
  { key: 'declared', color: 'declared', label: 'proofDeclared' },
] as const satisfies { key: keyof MonthIncome; color: keyof Colors; label: MessageKey }[];

/**
 * Earned income by month, split by how well it is proven. The chosen month's amounts are written
 * out underneath, so nothing has to be read from colour or height alone.
 */
export function MonthBars({ months }: { months: MonthIncome[] }) {
  const colors = useColors();
  const styles = useStyles();
  const { t, formatMonth } = useI18n();
  const [chosen, setChosen] = useState(months.length - 1);
  const highest = Math.max(...months.map((month) => month.total), 1);
  const month = months[chosen];

  return (
    <View style={styles.group}>
      <View role="radiogroup" aria-label={t('incomeTrend')} style={styles.chart}>
        {months.map((one, index) => (
          <Pressable
            key={one.month}
            role="radio"
            aria-checked={index === chosen}
            aria-label={formatMonth(one.month, 'long')}
            onPress={() => setChosen(index)}
            style={styles.slot}>
            <View style={styles.plot}>
              <View style={styles.bar}>
                {[...parts].reverse().map(({ key, color }) =>
                  one[key] > 0 ? (
                    <View
                      key={key}
                      style={{
                        height: Math.max(3, (one[key] / highest) * HEIGHT),
                        backgroundColor: colors[color],
                      }}
                    />
                  ) : null
                )}
              </View>
            </View>
            <ThemedText
              variant="small"
              numberOfLines={1}
              style={[styles.name, index === chosen && styles.nameChosen]}>
              {formatMonth(one.month, 'short')}
            </ThemedText>
          </Pressable>
        ))}
      </View>

      <View aria-live="polite">
        <View style={styles.line}>
          <ThemedText variant="bodyStrong" style={styles.words}>
            {formatMonth(month.month, 'long')}
          </ThemedText>
          <Money paise={month.total} />
        </View>
        {parts.map(({ key, color, label }) => (
          <View key={key} style={styles.line}>
            <View style={[styles.swatch, { backgroundColor: colors[color] }]} />
            <ThemedText variant="small" style={styles.words}>
              {t(label)}
            </ThemedText>
            <Money variant="small" paise={month[key]} />
          </View>
        ))}
      </View>
      <ThemedText variant="small">{t('tapMonth')}</ThemedText>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.sm },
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
    width: 28,
    gap: 2,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    overflow: 'hidden',
  },
  name: { paddingHorizontal: spacing.sm, borderRadius: radius.full, textAlign: 'center' },
  nameChosen: { backgroundColor: colors.brand, color: colors.onBrand },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  words: { flex: 1 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
}));
