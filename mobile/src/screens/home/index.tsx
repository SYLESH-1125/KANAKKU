import { useRouter } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useRef } from 'react';
import { Pressable, View, type ScrollViewInstance, type ViewInstance } from 'react-native';

import { ActionCard } from '@/components/action-card';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Character } from '@/components/character';
import { HealthCard } from '@/components/health-card';
import { MonthBars } from '@/components/month-bars';
import { Progress } from '@/components/progress';
import { RecordRow } from '@/components/record-row';
import { Screen } from '@/components/screen';
import { RoundButton } from '@/components/round-button';
import { Tile } from '@/components/tile';
import { ThemedText } from '@/components/themed-text';
import { findWeakest, homeFacts, incomeByMonth } from '@/db/insights';
import { monthSummary } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { useSession } from '@/account/session';
import { loadFacts } from '@/money-facts/load';
import { profileProgress, useProfile } from '@/profile/profile';
import { alertsIn } from '@/screens/checks/alerts';
import { sectionTitles } from '@/screens/setup';
import { Tour, type Places } from '@/screens/tour';
import { useTour } from '@/screens/tour/state';
import { makeStyles, radius, spacing } from '@/theme';
import { monthOf, toDay } from '@/utils/dates';

import { BackupLine } from './backup-line';
import { Month } from './month';
import { NextStep } from './next-step';
import { FinancialHome } from './financial-home';

async function load(db: SQLiteDatabase) {
  const month = monthOf(toDay(new Date()));
  const facts = await loadFacts(db);
  return {
    score: facts.score,
    change: facts.change,
    // Income without proof is everyday for cash work. A dot that never goes out says nothing.
    alerts: alertsIn(facts).filter(({ key }) => key !== 'alertUnproven').length,
    facts: await homeFacts(db, month),
    summary: await monthSummary(db, month),
    recent: facts.records.slice(0, 3),
    weakest: await findWeakest(db),
    months: await incomeByMonth(db, month, 6),
  };
}

export function Home() {
  const signedIn = Boolean(useSession((state) => state.session));
  return signedIn ? <FinancialHome /> : <LocalHome />;
}

function LocalHome() {
  const styles = useStyles();
  const { t } = useI18n();
  const router = useRouter();
  const profile = useProfile();
  const { value } = useLoaded(load);
  const touring = useTour(({ open }) => open);
  const scroller = useRef<ScrollViewInstance>(null);
  // Where things are on the screen, so the tour can point at them.
  const places = useRef<Places>({});
  const place = (stop: keyof Places) => (view: ViewInstance | null) => {
    // React invokes callback refs during commit; the tour reads this map from an effect.
    // eslint-disable-next-line react-hooks/refs
    places.current[stop] = view;
  };
  const { percent, next } = profileProgress(profile);
  const name = profile.name.trim();
  const about = [profile.occupations.map((one) => t(one)).join(', '), profile.place || profile.district]
    .filter(Boolean)
    .join(' · ');
  const started = value !== undefined && value.facts.totalRecords > 0;
  const earnedMonths = value?.months.filter((month) => month.total > 0).length ?? 0;

  return (
    <Screen
      scroller={scroller}
      title={`${name ? `${t('hello')}, ${name}` : t('hello')} 👋`}
      subtitle={about || undefined}
      picture={
        <Pressable
          role="button"
          aria-label={t('openProfile')}
          onPress={() => router.push('/profile')}
          style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}>
          <Character pose="face" height={50} width={50} />
        </Pressable>
      }
      action={
        <View ref={place('bell')} collapsable={false}>
          <RoundButton
            mark="bell"
            label={t('alertsTitle')}
            dot={value !== undefined && value.alerts > 0}
            onPress={() => router.push('/alerts')}
          />
        </View>
      }>
      <View ref={place('top')} collapsable={false} style={styles.start} />
      {touring && value ? <Tour places={places} scroller={scroller} /> : null}
      <BackupLine />
      {value ? (
        <Pressable
          ref={place('score')}
          role="button"
          aria-label={t('tileReady')}
          onPress={() => router.push('/score')}
          style={({ pressed }) => pressed && styles.pressed}>
          <HealthCard score={value.score} change={value.change} />
        </Pressable>
      ) : null}

      <View style={styles.tiles}>
        <View style={styles.row}>
          <View ref={place('scan')} collapsable={false} style={styles.spot}>
            <Tile
              icon="camera"
              title={t('tileScan')}
              label={t('addReceipt')}
              onPress={() => router.push('/add/receipt')}
            />
          </View>
          <View ref={place('check')} collapsable={false} style={styles.spot}>
            <Tile icon="check" title={t('tileCheck')} onPress={() => router.push('/checks')} />
          </View>
          <View ref={place('tax')} collapsable={false} style={styles.spot}>
            <Tile icon="tax" title={t('tileTax')} onPress={() => router.push('/tax')} />
          </View>
        </View>
        <View style={styles.row}>
          <View ref={place('flow')} collapsable={false} style={styles.spot}>
            <Tile icon="flow" title={t('tileFlow')} onPress={() => router.push('/forecast')} />
          </View>
          <View ref={place('dues')} collapsable={false} style={styles.spot}>
            <Tile
              icon="wallet"
              title={t('tileDues')}
              label={t('duesTitle')}
              onPress={() => router.push('/dues')}
            />
          </View>
          <View ref={place('ready')} collapsable={false} style={styles.spot}>
            <Tile icon="medal" title={t('tileReady')} onPress={() => router.push('/score')} />
          </View>
        </View>
      </View>

      <View style={styles.group}>
        <ActionCard
          icon="check"
          title="Income Inbox"
          hint="Review evidence questions, imported records and customer responses."
          onPress={() => router.push('/stage2')}
        />
        {value && !started ? (
          // Sits right under the receipt upload, so it must say how it differs from it.
          <ActionCard
            icon="cash"
            title={t('writeCash')}
            hint={t('writeCashHint')}
            onPress={() => router.push({ pathname: '/add/cash', params: { direction: 'IN' } })}
          />
        ) : null}
        <View ref={place('ask')} collapsable={false}>
          <ActionCard
            icon="ask"
            title={t('askTitle')}
            hint={t('askCardHint')}
            onPress={() => router.push('/ask')}
          />
        </View>
      </View>

      {started ? <Month summary={value.summary} facts={value.facts} /> : null}
      {value?.weakest ? <NextStep weakest={value.weakest} /> : null}

      {next ? (
        <Card tone="yellow">
          <ThemedText variant="bodyStrong">
            {t('profileProgress').replace('{n}', String(percent))}
          </ThemedText>
          <Progress percent={percent} label={t('setupTitle')} />
          <ThemedText variant="small">
            {t('profileNext').replace('{step}', t(sectionTitles[next]))}
          </ThemedText>
          <Button
            variant="secondary"
            title={t('continueSetup')}
            onPress={() => router.push({ pathname: '/setup/[step]', params: { step: next } })}
          />
        </Card>
      ) : null}

      {started ? (
        <Card>
          <ThemedText variant="heading" role="heading">
            {t('recent')}
          </ThemedText>
          <View>
            {value.recent.map((record) => (
              <RecordRow key={record.id} record={record} />
            ))}
          </View>
          <Button variant="quiet" title={t('seeAll')} onPress={() => router.push('/activity')} />
        </Card>
      ) : null}

      {started && earnedMonths > 0 ? (
        <Card>
          <ThemedText variant="heading" role="heading">
            {t('incomeTrend')}
          </ThemedText>
          <MonthBars months={value.months} />
          <Button
            variant="quiet"
            title={t('viewInsights')}
            onPress={() => router.push('/insights')}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  avatar: {
    width: 56,
    height: 56,
    overflow: 'hidden',
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderWidth: 3,
    borderColor: colors.paper,
    backgroundColor: colors.skyDeep,
  },
  pressed: { opacity: 0.8 },
  spot: { flex: 1 },
  // Takes no room between the cards.
  start: { position: 'absolute', top: 0 },
  group: { gap: spacing.md },
  tiles: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
}));
