import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Mark } from '@/components/icon';
import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { monthSoFar, type Part } from '@/money-facts/compare';
import { forecast } from '@/money-facts/forecast';
import type { Facts } from '@/money-facts/load';
import type { Question } from '@/money-facts/questions';
import { makeStyles, radius, spacing, useColors } from '@/theme';
import { formatMoney } from '@/utils/money';

/** One answer, added up from the worker's own records. */
export function Answer({ question, facts }: { question: Question; facts: Facts }) {
  const styles = useStyles();
  const { t, formatMonth } = useI18n();
  const router = useRouter();
  const more = (to: '/insights' | '/dues' | '/checks' | '/forecast' | '/score') => (
    <Button variant="secondary" title={t('seeMore')} onPress={() => router.push(to)} />
  );
  const { records, dues, flows, checks, score, today } = facts;

  switch (question) {
    case 'SUMMARY': {
      const now = monthSoFar(records, today);
      return (
        <>
          <ThemedText>{t('a_SUMMARY')}</ThemedText>
          <Line label={t('earned')} {...now.income} />
          <Line label={t('spentWord')} {...now.expenses} />
          <Line label={t('leftOver')} paise={now.left} change={null} />
          {more('/insights')}
        </>
      );
    }
    case 'OWED': {
      const total = dues.reduce((sum, { leftPaise }) => sum + leftPaise, 0);
      return (
        <>
          <ThemedText>
            {total > 0 ? t('a_OWED').replace('{n}', formatMoney(total)) : t('a_OWED_none')}
          </ThemedText>
          {dues.slice(0, 5).map((due) => (
            <View key={due.id} style={styles.line}>
              <ThemedText style={styles.words}>{due.customerName}</ThemedText>
              <Money paise={due.leftPaise} />
            </View>
          ))}
          {more('/dues')}
        </>
      );
    }
    case 'BEST': {
      const [best] = flows.filter(({ income }) => income > 0).sort((a, b) => b.income - a.income);
      return (
        <ThemedText>
          {best
            ? t('a_BEST')
                .replace('{month}', formatMonth(best.month, 'long'))
                .replace('{n}', formatMoney(best.income))
            : t('a_BEST_none')}
        </ThemedText>
      );
    }
    case 'UNPROVEN': {
      const { unproven } = checks;
      if (unproven.length === 0) {
        const hasWork = records.some((one) => one.category === 'WORK_INCOME' && !one.cancelled);
        return <ThemedText>{t(hasWork ? 'a_UNPROVEN_none' : 'noRecordsYet')}</ThemedText>;
      }
      const sum = unproven.reduce((total, { amountPaise }) => total + amountPaise, 0);
      return (
        <>
          <ThemedText>
            {t('a_UNPROVEN')
              .replace('{n}', String(unproven.length))
              .replace('{sum}', formatMoney(sum))}
          </ThemedText>
          {more('/checks')}
        </>
      );
    }
    case 'NEXT': {
      const next = forecast(flows, today)?.months[0].income;
      if (!next) {
        const earning = flows.filter(({ income }) => income > 0).length;
        return <ThemedText>{t('forecastLater').replace('{n}', String(earning))}</ThemedText>;
      }
      return (
        <>
          <ThemedText>
            {t('a_NEXT')
              .replace('{low}', formatMoney(next.low))
              .replace('{high}', formatMoney(next.high))}
          </ThemedText>
          {more('/forecast')}
        </>
      );
    }
    case 'SCORE':
      return (
        <>
          <ThemedText>
            {score.total === null
              ? `${t('scoreNotYet')}. ${t('scoreChecked').replace('{n}', String(score.checked))}`
              : t('a_SCORE').replace('{n}', String(score.total))}
          </ThemedText>
          {more('/score')}
        </>
      );
  }
}

function Line({ label, paise, change }: Part & { label: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <View style={styles.tick}>
        <Mark name="tick" size={16} color={colors.onBrand} />
      </View>
      <ThemedText style={styles.words}>{label}</ThemedText>
      <View style={styles.amount}>
        <Money paise={Math.abs(paise)} sign={paise < 0 ? '−' : undefined} />
        {change === null ? null : (
          <ThemedText variant="small" language="en">
            {`${change < 0 ? '−' : '+'}${Math.abs(change)}%`}
          </ThemedText>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  words: { flex: 1 },
  amount: { alignItems: 'flex-end' },
  tick: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm / 2,
    backgroundColor: colors.digital,
  },
}));
