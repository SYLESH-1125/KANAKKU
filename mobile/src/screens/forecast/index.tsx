import { useState } from 'react';
import { View } from 'react-native';

import { Card } from '@/components/card';
import { FlowBars } from '@/components/flow-bars';
import { Mark } from '@/components/icon';
import { InsightCard } from '@/components/insight-card';
import { ReconciledSummary } from '@/components/reconciled-summary';
import { Money } from '@/components/money';
import { StackScreen } from '@/components/screen';
import { Segments } from '@/components/segments';
import { ThemedText } from '@/components/themed-text';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { addRanges, forecast, type Range } from '@/money-facts/forecast';
import { loadFacts } from '@/money-facts/load';
import type { MonthFlow } from '@/money-facts/months';
import { makeStyles, radius, spacing, useColors } from '@/theme';
import { monthOf, type Day } from '@/utils/dates';
import { formatMoney } from '@/utils/money';

const periods = { nextMonth: 1, months3: 3, months6: 6 } as const;
type Period = keyof typeof periods;

export function ForecastScreen() {
  const { value } = useLoaded(loadFacts);
  return (
    <StackScreen>
      <ReconciledSummary />
      {value ? <ForecastView {...value} /> : null}
    </StackScreen>
  );
}

type Props = {
  flows: MonthFlow[];
  /** Work income of the month that is still running. */
  earnedSoFar: number;
  today: Day;
};

/** What may come in and go out, always as a range and always called an estimate. */
export function ForecastView({ flows, earnedSoFar, today }: Props) {
  const styles = useStyles();
  const { t } = useI18n();
  const [period, setPeriod] = useState<Period>('nextMonth');
  const made = forecast(flows, today);
  if (!made) {
    const earning = flows.filter(({ income }) => income > 0).length;
    return <InsightCard lines={[t('forecastLater').replace('{n}', String(earning))]} />;
  }

  const months = made.months.slice(0, periods[period]);
  const income = addRanges(months.map((month) => month.income));
  const known = months.flatMap(({ expenses }) => expenses ?? []);
  const expenses = known.length === months.length ? addRanges(known) : null;
  const left = expenses ? income.likely - expenses.likely : null;

  return (
    <>
      <Segments
        label={t('flowPeriod')}
        value={period}
        onChange={setPeriod}
        options={(Object.keys(periods) as Period[]).map((one) => ({ value: one, label: t(one) }))}
      />
      <Card>
        <FlowBars
          bars={[
            ...flows
              .slice(-6)
              .map((flow) => ({ month: flow.month, paise: flow.income, kind: 'flowPast' as const })),
            { month: monthOf(today), paise: earnedSoFar, kind: 'flowSoFar' },
            ...months.map((one) => ({
              month: one.month,
              paise: one.income.likely,
              kind: 'flowFuture' as const,
            })),
          ]}
        />
      </Card>
      <View style={styles.pair}>
        <Amount coming range={income} />
        <Amount coming={false} range={expenses} />
      </View>
      <InsightCard
        title={t('flowInsight')}
        lines={[
          ...(left === null
            ? []
            : [
                t(left >= 0 ? 'flowSpare' : 'flowShort').replace(
                  '{n}',
                  formatMoney(Math.abs(left))
                ),
              ]),
          t(`basis_${made.basis}`).replace('{n}', String(made.history)),
        ]}
      />
    </>
  );
}

function Amount({ coming, range }: { coming: boolean; range: Range | null }) {
  const colors = useColors();
  const styles = useStyles();
  const { t } = useI18n();
  return (
    <View style={[styles.amount, coming ? styles.in : styles.out]}>
      <View style={styles.arrow}>
        <Mark
          name={coming ? 'up' : 'down'}
          size={20}
          color={coming ? colors.digital : colors.disputed}
        />
      </View>
      <ThemedText variant="small" style={styles.label}>
        {t(coming ? 'flowIn' : 'flowOut')}
      </ThemedText>
      {range ? (
        <>
          <Money variant="heading" paise={range.likely} />
          <ThemedText variant="small">
            {t('flowRange')
              .replace('{low}', formatMoney(range.low))
              .replace('{high}', formatMoney(range.high))}
          </ThemedText>
        </>
      ) : (
        <ThemedText variant="small">{t('flowOutMissing')}</ThemedText>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  pair: { flexDirection: 'row', gap: spacing.md },
  amount: { flex: 1, gap: spacing.xs, padding: spacing.md, borderRadius: radius.md },
  in: { backgroundColor: colors.greenSoft },
  out: { backgroundColor: colors.redSoft },
  label: { color: colors.ink },
  arrow: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: colors.paper,
  },
}));
