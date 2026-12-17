import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { InsightCard } from '@/components/insight-card';
import { Progress } from '@/components/progress';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import type { Seasons } from '@/money-facts/seasons';
import { spacing } from '@/theme';
import { formatMoney } from '@/utils/money';

/** Which months bring more work than usual, and which bring less. */
export function SeasonsView({ seasons }: { seasons: Seasons }) {
  const { t, formatMonth } = useI18n();
  const { months, busy, slow, fullYear } = seasons;
  const highest = Math.max(...months.map(({ income }) => income), 1);
  const names = (list: string[]) => list.map((month) => formatMonth(month, 'long')).join(', ');
  return (
    <>
      <InsightCard
        lines={[
          busy.length > 0 ? t('seasonBusy').replace('{months}', names(busy)) : t('seasonEven'),
          ...(slow.length > 0 ? [t('seasonSlow').replace('{months}', names(slow))] : []),
        ]}
      />
      <Card>
        <ThemedText variant="heading" role="heading">
          {t('seasonTitle')}
        </ThemedText>
        {months.map(({ month, income, change }) => (
          <View key={month} style={styles.month}>
            <View style={styles.line}>
              <ThemedText variant="bodyStrong" style={styles.words}>
                {formatMonth(month, 'long')}
              </ThemedText>
              <ThemedText variant="small" language="en">
                {`${formatMoney(Math.round(income / 100) * 100)}  ${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change)}%`}
              </ThemedText>
            </View>
            <Progress
              percent={Math.round((income / highest) * 100)}
              label={formatMonth(month, 'long')}
            />
          </View>
        ))}
      </Card>
      <ThemedText variant="small">
        {fullYear ? t('seasonYear') : t('seasonPart').replace('{n}', String(months.length))}
      </ThemedText>
    </>
  );
}

const styles = StyleSheet.create({
  month: { gap: spacing.xs, paddingVertical: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  words: { flex: 1 },
});
