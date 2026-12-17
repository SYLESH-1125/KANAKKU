import { useRouter } from 'expo-router';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useState } from 'react';
import { SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Character } from '@/components/character';
import { Chips } from '@/components/chips';
import { Field } from '@/components/field';
import { RecordRow } from '@/components/record-row';
import { Sky } from '@/components/sky';
import { ThemedText } from '@/components/themed-text';
import { filterRecords, kinds, noFilter, periods } from '@/db/filter-records';
import { listRecords, type MoneyRecord } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { makeStyles, radius, spacing } from '@/theme';
import { toDay, type Day } from '@/utils/dates';

type DayOfRecords = { day: Day; data: MoneyRecord[] };

const load = (db: SQLiteDatabase) => listRecords(db);

function byDay(records: MoneyRecord[]): DayOfRecords[] {
  const days: DayOfRecords[] = [];
  for (const record of records) {
    const latest = days.at(-1);
    if (latest?.day === record.occurredOn) latest.data.push(record);
    else days.push({ day: record.occurredOn, data: [record] });
  }
  return days;
}

/** The records of one day share one card, so their threads stay joined. */
function DayRow(row: { item: MoneyRecord; index: number; section: DayOfRecords }) {
  const styles = useStyles();
  return (
    <View
      style={[
        styles.row,
        row.index === 0 && styles.first,
        row.index === row.section.data.length - 1 && styles.last,
      ]}>
      <RecordRow record={row.item} />
    </View>
  );
}

/** Every record on the phone, by date, with search and filters. */
export function Activity() {
  const styles = useStyles();
  const { t, formatDay } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { value: records } = useLoaded(load);
  const [filter, setFilter] = useState(noFilter);
  const days = records ? byDay(filterRecords(records, filter, toDay(new Date()))) : [];
  const empty = records?.length === 0;

  return (
    <SectionList
      sections={days}
      keyExtractor={(record) => record.id}
      renderItem={(row) => <DayRow {...row} />}
      renderSectionHeader={({ section }) => (
        <ThemedText variant="bodyStrong" role="heading" style={styles.day}>
          {formatDay(section.day)}
        </ThemedText>
      )}
      ListHeaderComponent={
        <View style={styles.top}>
          <View style={[styles.sky, { top: -insets.top - spacing.md }]}>
            <Sky />
          </View>
          <ThemedText variant="title" role="heading">
            {t('tabActivity')}
          </ThemedText>
          {empty ? null : (
            <>
              <Field
                label={t('search')}
                value={filter.search}
                onChangeText={(search) => setFilter({ ...filter, search })}
                returnKeyType="search"
                autoCorrect={false}
                maxLength={60}
              />
              <Chips
                label={t('showLabel')}
                value={filter.kind}
                onChange={(kind) => setFilter({ ...filter, kind })}
                options={kinds.map((value) => ({
                  value,
                  label: t(value === 'RECEIPT' ? 'RECEIPTS' : value),
                }))}
              />
              <Chips
                label={t('whenLabel')}
                value={filter.period}
                onChange={(period) => setFilter({ ...filter, period })}
                options={periods.map((value) => ({ value, label: t(value) }))}
              />
            </>
          )}
        </View>
      }
      ListEmptyComponent={
        records ? (
          <View style={styles.empty}>
            {empty ? <Character pose="work" height={220} width={170} style={styles.picture} /> : null}
            <ThemedText>{t(empty ? 'timelineEmpty' : 'nothingFound')}</ThemedText>
            {empty ? (
              <Button title={t('tabAdd')} onPress={() => router.push('/add')} />
            ) : (
              <Button
                variant="secondary"
                title={t('clearFilters')}
                onPress={() => setFilter(noFilter)}
              />
            )}
          </View>
        ) : undefined
      }
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      style={styles.list}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md }]}
    />
  );
}

const useStyles = makeStyles((colors) => ({
  list: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  top: { gap: spacing.md },
  day: { paddingTop: spacing.lg, paddingBottom: spacing.sm },
  sky: { position: 'absolute', left: -spacing.md, right: -spacing.md, height: 420 },
  row: { paddingHorizontal: spacing.md, backgroundColor: colors.surface },
  first: { paddingTop: spacing.xs, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md },
  last: {
    paddingBottom: spacing.xs,
    borderBottomLeftRadius: radius.md,
    borderBottomRightRadius: radius.md,
  },
  picture: { alignSelf: 'center' },
  empty: { gap: spacing.lg, paddingTop: spacing.lg },
}));
