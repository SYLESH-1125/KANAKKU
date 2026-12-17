import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Share, View } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { InsightCard } from '@/components/insight-card';
import { Money } from '@/components/money';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { closeDue, listDues, type Due } from '@/db/dues';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';
import { toDay } from '@/utils/dates';
import { formatMoney } from '@/utils/money';

import { Receive } from './receive';

/** Who still has to pay, with a way to remind them and to turn the payment into a record. */
export function DuesScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const { value: dues, reload } = useLoaded(listDues);
  if (!dues) return null;
  const total = dues.reduce((sum, { leftPaise }) => sum + leftPaise, 0);
  return (
    <StackScreen>
      {dues.length === 0 ? (
        <InsightCard lines={[t('duesEmpty')]} />
      ) : (
        <Card tone="lime">
          <ThemedText>{t('duesTotal')}</ThemedText>
          <Money variant="figure" paise={total} />
        </Card>
      )}
      <Button title={t('dueAdd')} onPress={() => router.push('/dues/add')} />
      {dues.map((due) => (
        // A part payment starts the card again, so its form never shows the old amount.
        <DueCard key={`${due.id} ${due.leftPaise}`} due={due} onChanged={reload} />
      ))}
      <ThemedText variant="small">{t('dueNote')}</ThemedText>
    </StackScreen>
  );
}

function DueCard({ due, onChanged }: { due: Due; onChanged: () => Promise<void> }) {
  const styles = useStyles();
  const { t, formatDay } = useI18n();
  const db = useSQLiteContext();
  const [open, setOpen] = useState<'receive' | 'close' | null>(null);
  const late = due.dueOn !== null && due.dueOn < toDay(new Date());

  // The worker picks the app and the person, and can change the words before sending.
  const remind = () =>
    Share.share({
      message: t('dueMessage')
        .replace('{name}', () => due.customerName)
        .replace('{n}', () => formatMoney(due.leftPaise))
        .replace('{work}', () => due.description),
    }).catch(() => {});

  return (
    <Card>
      <View style={styles.top}>
        <View style={styles.words}>
          <ThemedText variant="heading" role="heading">
            {due.customerName}
          </ThemedText>
          <ThemedText>{due.description}</ThemedText>
        </View>
        <Money variant="heading" paise={due.leftPaise} />
      </View>
      {due.dueOn ? (
        <ThemedText variant="small" style={late && styles.late}>
          {t(late ? 'dueLate' : 'dueBy').replace('{day}', formatDay(due.dueOn))}
        </ThemedText>
      ) : null}
      {due.paidPaise > 0 ? (
        <ThemedText variant="small">
          {t('duePaidSoFar').replace('{n}', formatMoney(due.paidPaise))}
        </ThemedText>
      ) : null}

      {open === 'receive' ? (
        <Receive due={due} onSaved={onChanged} onCancel={() => setOpen(null)} />
      ) : open === 'close' ? (
        <View style={styles.actions}>
          <ThemedText>{t('dueCloseAsk')}</ThemedText>
          <Button
            variant="danger"
            title={t('dueYesClose')}
            onPress={async () => {
              await closeDue(db, due.id);
              await onChanged();
            }}
          />
          <Button variant="quiet" title={t('cancel')} onPress={() => setOpen(null)} />
        </View>
      ) : (
        <View style={styles.actions}>
          <Button title={t('dueReceive')} onPress={() => setOpen('receive')} />
          <Button variant="secondary" title={t('dueRemind')} onPress={remind} />
          <Button variant="quiet" title={t('dueClose')} onPress={() => setOpen('close')} />
        </View>
      )}
    </Card>
  );
}

const useStyles = makeStyles((colors) => ({
  top: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: spacing.sm },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 140 },
  late: { color: colors.disputed },
  actions: { gap: spacing.sm, paddingTop: spacing.sm },
}));
