import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Choices } from '@/components/choices';
import { Card } from '@/components/card';
import { Detail } from '@/components/detail';
import { Field } from '@/components/field';
import { Money } from '@/components/money';
import { StackScreen } from '@/components/screen';
import { SendLink } from '@/components/send-link';
import { SewnStitch } from '@/components/sewn-stitch';
import { SignaturePad } from '@/components/signature-pad';
import { ThemedText } from '@/components/themed-text';
import { addAcknowledgement, getRecord, type Outcome } from '@/db/records';
import { useLoaded } from '@/hooks/use-loaded';
import { useI18n, type MessageKey } from '@/i18n';
import { makeStyles, spacing } from '@/theme';
import { parseMoney } from '@/utils/money';
import { saveSignature, type Signature } from '@/utils/signature';

type YesNo = 'YES' | 'NO';

/** Shown to the customer on the worker's phone. It shows this one record and nothing else. */
export function Acknowledge() {
  const styles = useStyles();
  const { t, formatDay, language } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const { id, after } = useLocalSearchParams<{ id: string; after?: string }>();
  const { value: record } = useLoaded(
    useCallback((from: SQLiteDatabase) => getRecord(from, id), [id])
  );
  const [workDone, setWorkDone] = useState<YesNo | null>(null);
  const [amountRight, setAmountRight] = useState<YesNo | null>(null);
  const [paid, setPaid] = useState<YesNo | null>(null);
  // Never filled in for them: the amount is worth something only if the customer gives it.
  const [amount, setAmount] = useState('');
  const [signature, setSignature] = useState<Signature | null>(null);
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<'asking' | 'saving' | 'failed' | Outcome>('asking');

  if (record === undefined) return null;
  if (record === null) {
    return (
      <StackScreen>
        <ThemedText>{t('notFound')}</ThemedText>
      </StackScreen>
    );
  }

  const { version } = record;
  const paidPaise = paid === 'NO' ? 0 : parseMoney(amount);
  const leave = () =>
    after ? router.replace({ pathname: '/transaction/[id]/saved', params: { id } }) : router.back();

  async function confirm() {
    if (!workDone || !amountRight || !paid || paidPaise === null) return setTried(true);
    setState('saving');
    try {
      const outcome = await addAcknowledgement(db, {
        transactionId: id,
        version,
        answers: {
          workDone: workDone === 'YES',
          amountRight: amountRight === 'YES',
          paid: paid === 'YES',
          paidPaise,
        },
        language,
        signature: signature && saveSignature(signature),
      });
      if (outcome === 'AGREED') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      setState(outcome);
    } catch {
      setState('failed');
    }
  }

  if (state === 'AGREED' || state === 'DISAGREED') {
    return (
      <StackScreen>
        <View style={styles.thanks}>
          {state === 'AGREED' ? <SewnStitch status="CUSTOMER_CORROBORATED" height={136} /> : null}
          <ThemedText variant="title" role="heading">
            {t('thankYou')}
          </ThemedText>
          <ThemedText>{t('returnPhone')}</ThemedText>
        </View>
        <Button title={t('done')} onPress={leave} />
      </StackScreen>
    );
  }

  const question = (label: MessageKey, value: YesNo | null, onChange: (value: YesNo) => void) => (
    <Choices
      label={t(label)}
      value={value}
      onChange={onChange}
      error={tried && !value ? t('answerAll') : null}
      options={[
        { value: 'YES', label: t('YES') },
        { value: 'NO', label: t('NO') },
      ]}
    />
  );

  return (
    <StackScreen>
      <View>
        <ThemedText variant="small">{t('givePhone')}</ThemedText>
        <ThemedText variant="title" role="heading">
          {t('checkDetails')}
        </ThemedText>
      </View>
      <Card>
        <Detail label={t('work')} value={record.description} />
        <Detail label={t('date')} value={formatDay(record.occurredOn)} />
        <Detail label={t('howPaid')} value={t(record.paymentMethod)} />
        {record.customerName ? <Detail label={t('customer')} value={record.customerName} /> : null}
      </Card>

      {question('askWorkDone', workDone, setWorkDone)}
      <View style={styles.group}>
        <Money variant="figure" paise={record.amountPaise} />
        {question('askAmountRight', amountRight, setAmountRight)}
      </View>
      {question('askPaid', paid, setPaid)}
      {paid === 'YES' ? (
        <Field
          label={t('askHowMuch')}
          large
          value={amount}
          onChangeText={setAmount}
          placeholder="₹"
          keyboardType="decimal-pad"
          maxLength={16}
          error={tried && paidPaise === null ? t('amountError') : null}
        />
      ) : null}

      <SignaturePad onChange={setSignature} />
      <View style={styles.answers}>
        <ThemedText variant="small">{t('consentNote')}</ThemedText>
        {state === 'failed' ? (
          <ThemedText role="alert" style={styles.failed}>
            {t('saveFailed')}
          </ThemedText>
        ) : null}
        <Button title={t('confirmAnswers')} loading={state === 'saving'} onPress={confirm} />
        {after ? (
          <>
            <Button
              variant="quiet"
              title={t('skipCustomer')}
              disabled={state === 'saving'}
              onPress={leave}
            />
            <ThemedText variant="small">{t('skipNote')}</ThemedText>
            <SendLink id={id} />
          </>
        ) : null}
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  thanks: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl },
  group: { gap: spacing.xs },
  answers: { gap: spacing.md },
  failed: { color: colors.disputed },
}));
