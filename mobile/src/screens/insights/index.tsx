import { useRouter } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Character } from '@/components/character';
import { Chips } from '@/components/chips';
import { Detail } from '@/components/detail';
import { MonthBars } from '@/components/month-bars';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { homeFacts, incomeByMonth } from '@/db/insights';
import { monthSummary } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { useSession } from '@/account/session';
import { ReconciledSummary } from '@/components/reconciled-summary';
import { loadFacts } from '@/money-facts/load';
import { findSeasons } from '@/money-facts/seasons';
import { ForecastView } from '@/screens/forecast';
import { Month } from '@/screens/home/month';
import { spacing } from '@/theme';
import { monthOf, toDay } from '@/utils/dates';
import { formatMoney } from '@/utils/money';

import { SeasonsView } from './seasons';
import { Stage3Insights } from './stage3';

async function load(db: SQLiteDatabase) {
  const month = monthOf(toDay(new Date()));
  const { flows, earnedSoFar, today } = await loadFacts(db);
  return {
    flows,
    earnedSoFar,
    today,
    facts: await homeFacts(db, month),
    summary: await monthSummary(db, month),
    months: await incomeByMonth(db, month, 6),
  };
}

type Loaded = Awaited<ReturnType<typeof load>>;

const views = ['viewOverview', 'viewTrends', 'viewSeasons', 'viewForecast'] as const;

export function Insights() {
  const signedIn = Boolean(useSession((state) => state.session));
  return signedIn ? <Stage3Insights /> : <LocalInsights />;
}

function FinancialInsights() {
  const router = useRouter();
  return <Screen title="Insights" subtitle="Your recorded work and supporting information">
    <ReconciledSummary />
    <Button variant="secondary" title="See TrustGraph" onPress={() => router.push('/stage2-graph')} />
    <Button variant="quiet" title="Open Income Inbox" onPress={() => router.push('/stage2')} />
    <Card><ThemedText variant="small">Income patterns, forecasts and readiness analysis need more history and are not shown as verified results here.</ThemedText></Card>
  </Screen>;
}

function LocalInsights() {
  const { t } = useI18n();
  const router = useRouter();
  const { value } = useLoaded(load);
  const [view, setView] = useState<(typeof views)[number]>('viewOverview');
  const empty = value?.facts.totalRecords === 0;

  return (
    <Screen title={t('tabInsights')}>
      <Chips
        label={t('tabInsights')}
        value={view}
        onChange={setView}
        options={views.map((one) => ({ value: one, label: t(one) }))}
      />
      {empty ? (
        <>
          <Helper words={t('nextFirst')} />
          <Button title={t('tabAdd')} onPress={() => router.push('/add')} />
        </>
      ) : value ? (
        <Chosen view={view} value={value} />
      ) : null}
    </Screen>
  );
}

function Chosen({ view, value }: { view: (typeof views)[number]; value: Loaded }) {
  const { t, formatDay } = useI18n();
  const { facts, summary, months } = value;
  if (view === 'viewOverview') {
    return (
      <>
        <Month summary={summary} facts={facts} />
        {facts.firstDay ? (
          <Card>
            <Detail label={t('recordsSince')} value={formatDay(facts.firstDay)} />
          </Card>
        ) : null}
      </>
    );
  }
  if (view === 'viewTrends') {
    const now = months[months.length - 1];
    return (
      <>
        <Card>
          <ThemedText variant="heading" role="heading">
            {t('incomeTrend')}
          </ThemedText>
          <MonthBars months={months} />
        </Card>
        <Card>
          <ThemedText variant="heading" role="heading">
            {t('THIS_MONTH')}
          </ThemedText>
          {now.workingDays > 0 ? (
            <>
              <Detail label={t('workingDays')} value={String(now.workingDays)} language="en" />
              <Detail
                label={t('perDay')}
                value={formatMoney(Math.round(now.total / now.workingDays / 100) * 100)}
                language="en"
              />
            </>
          ) : (
            <ThemedText>{t('noIncomeMonth')}</ThemedText>
          )}
        </Card>
      </>
    );
  }
  if (view === 'viewForecast') return <ForecastView {...value} />;
  const seasons = findSeasons(value.flows);
  return seasons ? (
    <SeasonsView seasons={seasons} />
  ) : (
    <Helper words={t('seasonNeeds').replace('{n}', String(value.flows.length))} />
  );
}

/** The helper at his laptop, saying what is needed before there is something to show. */
function Helper({ words }: { words: string }) {
  return (
    <Card tone="yellow" style={styles.helper}>
      <Character pose="work" height={150} width={114} />
      <ThemedText style={styles.words}>{words}</ThemedText>
    </Card>
  );
}

const styles = StyleSheet.create({
  helper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingBottom: 0 },
  words: { flex: 1, paddingBottom: spacing.md },
});
