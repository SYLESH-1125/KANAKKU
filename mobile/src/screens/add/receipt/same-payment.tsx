import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { RecordRow } from '@/components/record-row';
import { ThemedText } from '@/components/themed-text';
import type { MoneyRecord } from '@/db/records';
import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';

type Props = { record: MoneyRecord; onSame: () => Promise<void>; onDifferent: () => void };

/** Asked when the worker seems to have typed in this payment before adding its receipt. */
export function SamePayment({ record, onSame, onDifferent }: Props) {
  const styles = useStyles();
  const { t, formatDay } = useI18n();
  const [state, setState] = useState<'ready' | 'saving' | 'failed'>('ready');

  async function add() {
    setState('saving');
    await onSame().catch(() => setState('failed'));
  }

  return (
    <>
      <View>
        <ThemedText variant="title" role="heading">
          {t('samePayment')}
        </ThemedText>
        <ThemedText>{t('samePaymentHint')}</ThemedText>
      </View>
      <View>
        <ThemedText variant="small">{formatDay(record.occurredOn)}</ThemedText>
        <RecordRow record={record} />
      </View>
      <View style={styles.actions}>
        {state === 'failed' ? (
          <ThemedText role="alert" style={styles.failed}>
            {t('saveFailed')}
          </ThemedText>
        ) : null}
        <Button title={t('yesSame')} loading={state === 'saving'} onPress={add} />
        <Button
          variant="secondary"
          title={t('noDifferent')}
          disabled={state === 'saving'}
          onPress={onDifferent}
        />
      </View>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  actions: { gap: spacing.sm },
  failed: { color: colors.disputed },
}));
