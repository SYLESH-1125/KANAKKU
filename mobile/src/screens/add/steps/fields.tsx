import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Choices } from '@/components/choices';
import { DayChoice } from '@/components/day-choice';
import { Field } from '@/components/field';
import { categories } from '@/components/record-form';
import { ThemedText } from '@/components/themed-text';
import type { PaymentMethod } from '@/db/records';
import { useI18n, type MessageKey } from '@/i18n';
import { occupations, useProfile } from '@/profile/profile';
import { spacing } from '@/theme';

import type { StepProps } from './steps';

const methods: PaymentMethod[] = ['CASH', 'UPI', 'BANK', 'OTHER'];

export function MethodStep({ draft, change }: StepProps) {
  const { t } = useI18n();
  const router = useRouter();
  const digital = draft.paymentMethod === 'UPI' || draft.paymentMethod === 'BANK';
  return (
    <>
      <Choices
        label={t('howPaid')}
        value={draft.paymentMethod}
        onChange={(paymentMethod) => change({ paymentMethod })}
        options={methods.map((value) => ({ value, label: t(value) }))}
      />
      {digital ? (
        <View style={styles.group}>
          <ThemedText>{t('strongerReceipt')}</ThemedText>
          <Button
            variant="secondary"
            title={t('addReceipt')}
            onPress={() => router.push('/add/receipt')}
          />
        </View>
      ) : null}
      <Choices
        label={t('kindOfMoney')}
        hint={t('onlyWorkCounts')}
        value={draft.category}
        onChange={(category) => change({ category })}
        options={categories.IN.map((value) => ({ value, label: t(value) }))}
      />
    </>
  );
}

export function WorkStep({ draft, change, problems }: StepProps) {
  const { t } = useI18n();
  const mine = useProfile((profile) => profile.occupations);
  const earned = draft.category === 'WORK_INCOME';
  const types = mine.length > 0 ? mine : occupations;

  if (!earned) return <Description {...{ draft, change, problems }} label="whatFor" />;
  return (
    <>
      <Description {...{ draft, change, problems }} label="workDone" example="workExample" />
      {/* With one kind of work in the profile there is nothing to choose. */}
      {types.length > 1 ? (
        <Choices
          label={t('workTypeLabel')}
          value={draft.workType as (typeof occupations)[number] | null}
          onChange={(workType) => change({ workType })}
          options={types.map((value) => ({ value, label: t(value) }))}
        />
      ) : null}
      <DayChoice
        optional
        label={t('orderedOn')}
        value={draft.orderedOn}
        onChange={(orderedOn) => change({ orderedOn })}
      />
      <DayChoice
        optional
        label={t('completedOn')}
        value={draft.completedOn}
        onChange={(completedOn) => change({ completedOn })}
        error={problems.includes('dateOrderError') ? t('dateOrderError') : null}
      />
    </>
  );
}

export function CustomerStep({ draft, change, problems }: StepProps) {
  const { t } = useI18n();
  return (
    <>
      <ThemedText>{t('customerOptional')}</ThemedText>
      <Field
        label={t('customerName')}
        value={draft.customerName}
        onChangeText={(customerName) => change({ customerName })}
        autoCapitalize="words"
        maxLength={60}
      />
      <Field
        label={t('customerPhone')}
        value={draft.customerPhone}
        onChangeText={(customerPhone) => change({ customerPhone })}
        keyboardType="phone-pad"
        maxLength={16}
        error={problems.includes('phoneError') ? t('phoneError') : null}
      />
      {draft.category === 'WORK_INCOME' ? (
        <Choices
          label={t('repeatQuestion')}
          value={draft.repeatCustomer}
          onChange={(repeatCustomer) => change({ repeatCustomer })}
          options={[
            { value: 'YES', label: t('YES') },
            { value: 'NO', label: t('NO') },
          ]}
        />
      ) : null}
    </>
  );
}

export function PaymentStep({ draft, change, problems }: StepProps) {
  const { t } = useI18n();
  return (
    <>
      <Amount {...{ draft, change, problems }} />
      <DayChoice
        label={t('receivedWhen')}
        value={draft.occurredOn}
        onChange={(occurredOn) => change({ occurredOn })}
      />
      <Choices
        label={t('fullOrPart')}
        value={draft.part}
        onChange={(part) => change({ part })}
        options={[
          { value: 'FULL', label: t('fullPayment') },
          { value: 'PART', label: t('partPayment') },
        ]}
      />
      <Field
        label={t('notes')}
        value={draft.notes}
        onChangeText={(notes) => change({ notes })}
        multiline
        maxLength={300}
      />
    </>
  );
}

export function CategoryStep({ draft, change }: StepProps) {
  const { t } = useI18n();
  return (
    <Choices
      label={t('kindOfMoney')}
      value={draft.category}
      onChange={(category) => change({ category })}
      options={categories.OUT.map((value) => ({ value, label: t(value) }))}
    />
  );
}

export function SpendStep({ draft, change, problems }: StepProps) {
  const { t } = useI18n();
  return (
    <>
      <Amount {...{ draft, change, problems }} />
      <Description {...{ draft, change, problems }} label="whatFor" example="spendExample" />
      <DayChoice
        label={t('paidWhen')}
        value={draft.occurredOn}
        onChange={(occurredOn) => change({ occurredOn })}
      />
      <Choices
        label={t('howPaid')}
        value={draft.paymentMethod}
        onChange={(paymentMethod) => change({ paymentMethod })}
        options={methods.map((value) => ({ value, label: t(value) }))}
      />
      <Field
        label={t('paidTo')}
        value={draft.customerName}
        onChangeText={(customerName) => change({ customerName })}
        autoCapitalize="words"
        maxLength={60}
      />
    </>
  );
}

function Amount({ draft, change, problems }: StepProps) {
  const { t } = useI18n();
  return (
    <Field
      label={t('amount')}
      large
      value={draft.amount}
      onChangeText={(amount) => change({ amount })}
      placeholder="₹"
      keyboardType="decimal-pad"
      maxLength={16}
      autoFocus={!draft.amount}
      error={problems.includes('amountError') ? t('amountError') : null}
    />
  );
}

type DescriptionProps = StepProps & { label: MessageKey; example?: MessageKey };

function Description({ draft, change, problems, label, example }: DescriptionProps) {
  const { t } = useI18n();
  return (
    <Field
      label={t(label)}
      value={draft.description}
      onChangeText={(description) => change({ description })}
      placeholder={example && t(example)}
      maxLength={120}
      error={problems.includes('descriptionError') ? t('descriptionError') : null}
    />
  );
}

const styles = StyleSheet.create({ group: { gap: spacing.sm } });
