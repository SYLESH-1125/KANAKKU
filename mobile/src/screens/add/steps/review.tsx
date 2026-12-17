import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Detail } from '@/components/detail';
import { KeptFile } from '@/components/kept-file';
import { Money } from '@/components/money';
import { ThemedText } from '@/components/themed-text';
import type { Direction } from '@/db/records';
import type { Draft } from '@/drafts/entry-draft';
import { useI18n, type MessageKey } from '@/i18n';
import { spacing } from '@/theme';
import { parseMoney } from '@/utils/money';

import { stepsFor, stepTitles, type StepName } from './steps';

/** Everything that will be saved, grouped by the step that can change it. */
export function Review({ direction, draft }: { direction: Direction; draft: Draft }) {
  const { t, formatDay } = useI18n();
  const router = useRouter();
  const earned = draft.category === 'WORK_INCOME';
  const amount = parseMoney(draft.amount);
  const day = (value: string | null) => value && formatDay(value);

  const rows: Partial<Record<StepName, [MessageKey, string | null][]>> = {
    method: [
      ['howPaid', t(draft.paymentMethod)],
      ['kindOfMoney', t(draft.category)],
    ],
    work: [
      [earned ? 'work' : 'whatFor', draft.description.trim()],
      ['workTypeLabel', earned && draft.workType ? t(draft.workType as MessageKey) : null],
      ['orderDay', earned ? day(draft.orderedOn) : null],
      ['doneDay', earned ? day(draft.completedOn) : null],
    ],
    customer: [
      ['customer', draft.customerName.trim()],
      ['phone', draft.customerPhone.trim()],
      ['cameBefore', earned && draft.repeatCustomer ? t(draft.repeatCustomer) : null],
    ],
    payment: [
      ['receivedDay', day(draft.occurredOn)],
      ['paymentPart', t(draft.part === 'PART' ? 'partPayment' : 'fullPayment')],
      ['notesLabel', draft.notes.trim()],
    ],
    category: [['kindOfMoney', t(draft.category)]],
    spend: [
      ['whatFor', draft.description.trim()],
      ['paidDay', day(draft.occurredOn)],
      ['howPaid', t(draft.paymentMethod)],
      ['recipient', draft.customerName.trim()],
    ],
    bill: [],
  };

  return (
    <View style={styles.groups}>
      {amount === null ? null : <Money variant="figure" paise={amount} />}
      {stepsFor[direction]
        .filter((step) => step !== 'review')
        .map((step) => {
          const filled = rows[step]!.filter((row): row is [MessageKey, string] => Boolean(row[1]));
          return (
            <Card key={step}>
              {filled.map(([label, value]) => (
                <Detail key={label} label={t(label)} value={value} />
              ))}
              {step === 'bill' && draft.bill ? (
                <KeptFile title="billTitle" fileName={draft.bill.fileName} />
              ) : null}
              {filled.length === 0 && !(step === 'bill' && draft.bill) ? (
                <Detail label={t(stepTitles[step])} value={t('notFilled')} />
              ) : null}
              <Button
                variant="quiet"
                title={t(changeNames[step])}
                onPress={() =>
                  router.push({
                    pathname: '/add/steps/[step]',
                    params: { step, direction, only: '1' },
                  })
                }
              />
            </Card>
          );
        })}
    </View>
  );
}

const changeNames: Record<Exclude<StepName, 'review'>, MessageKey> = {
  method: 'changeMethod',
  work: 'changeWork',
  customer: 'changeCustomer',
  payment: 'changeAmount',
  category: 'changeKind',
  spend: 'changeAmount',
  bill: 'changeBill',
};

const styles = StyleSheet.create({ groups: { gap: spacing.md } });
