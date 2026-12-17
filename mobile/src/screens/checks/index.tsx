import { View } from 'react-native';

import { Card } from '@/components/card';
import { InsightCard } from '@/components/insight-card';
import { RecordRow } from '@/components/record-row';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import type { MoneyRecord } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { loadFacts } from '@/money-facts/load';

const SHOWN = 10;

/** Compares the records with each other and with their proof, and lists what does not settle. */
export function ChecksScreen() {
  const { t } = useI18n();
  const { value } = useLoaded(loadFacts);
  if (!value) return null;
  const { repeats, disputed, unproven } = value.checks;

  if (repeats.length + disputed.length + unproven.length === 0) {
    return (
      <StackScreen>
        <InsightCard lines={[t(value.records.length > 0 ? 'allClear' : 'noRecordsYet')]} />
      </StackScreen>
    );
  }
  return (
    <StackScreen>
      <Group title={t('proofDisputed')} hint={t('nextDisputed')} records={disputed} />
      <Group title={t('repeatsTitle')} hint={t('repeatsHint')} records={repeats.flat()} />
      <Group title={t('unprovenTitle')} hint={t('unprovenHint')} records={unproven} />
    </StackScreen>
  );
}

function Group(props: { title: string; hint: string; records: MoneyRecord[] }) {
  const { t } = useI18n();
  const { title, hint, records } = props;
  if (records.length === 0) return null;
  return (
    <Card>
      <ThemedText variant="heading" role="heading">
        {title}
      </ThemedText>
      <ThemedText variant="small">{hint}</ThemedText>
      <View>
        {records.slice(0, SHOWN).map((record) => (
          <RecordRow key={record.id} record={record} />
        ))}
      </View>
      {records.length > SHOWN ? (
        <ThemedText variant="small">
          {t('moreLike').replace('{n}', String(records.length - SHOWN))}
        </ThemedText>
      ) : null}
    </Card>
  );
}
