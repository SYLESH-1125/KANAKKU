import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Choices } from '@/components/choices';
import { Field } from '@/components/field';
import { ThemedText } from '@/components/themed-text';
import { receiveDue, type Due } from '@/db/dues';
import { useI18n } from '@/i18n';
import { makeStyles, spacing } from '@/theme';
import { toDay } from '@/utils/dates';
import { editableMoney, formatMoney, parseMoney } from '@/utils/money';

const methods = ['CASH', 'UPI', 'BANK'] as const;

type Props = { due: Due; onSaved: () => Promise<void>; onCancel: () => void };

/** The customer paid, all of it or a part. Saving makes an ordinary income record. */
export function Receive({ due, onSaved, onCancel }: Props) {
  const styles = useStyles();
  const { t } = useI18n();
  const db = useSQLiteContext();
  // Made once, so pressing Save twice still saves one record.
  const [id] = useState(() => Crypto.randomUUID());
  const [amount, setAmount] = useState(editableMoney(due.leftPaise));
  const [method, setMethod] = useState<(typeof methods)[number]>('CASH');
  const [state, setState] = useState<'ready' | 'saving' | 'wrong' | 'failed'>('ready');

  async function save() {
    const paise = parseMoney(amount);
    if (paise === null || paise > due.leftPaise) return setState('wrong');
    setState('saving');
    try {
      await receiveDue(db, due, {
        id,
        amountPaise: paise,
        paymentMethod: method,
        paidOn: toDay(new Date()),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await onSaved();
    } catch {
      setState('failed');
    }
  }

  return (
    <View style={styles.form}>
      <Field
        large
        label={t('dueHowMuch')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={
          state === 'wrong' ? t('dueTooMuch').replace('{n}', formatMoney(due.leftPaise)) : null
        }
      />
      <Choices
        label={t('howPaid')}
        options={methods.map((one) => ({ value: one, label: t(one) }))}
        value={method}
        onChange={setMethod}
      />
      {state === 'failed' ? (
        <ThemedText role="alert" style={styles.problem}>
          {t('saveFailed')}
        </ThemedText>
      ) : null}
      <Button title={t('dueSave')} loading={state === 'saving'} onPress={save} />
      <Button variant="quiet" title={t('cancel')} onPress={onCancel} />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  form: { gap: spacing.md, paddingTop: spacing.sm },
  problem: { color: colors.disputed },
}));
