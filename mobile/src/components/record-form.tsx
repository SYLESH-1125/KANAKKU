import { useRef, useState, type ReactNode } from 'react';
import { Pressable, View, type TextInputInstance } from 'react-native';

import type { Category, Direction, PaymentMethod, RecordDetails } from '@/db/records';
import { useI18n } from '@/i18n';
import { familyMember, useFamily } from '@/profile/family';
import { makeStyles, radius, spacing, touchTarget } from '@/theme';
import { toDay } from '@/utils/dates';
import { editableMoney, parseMoney } from '@/utils/money';
import { parsePhone } from '@/utils/phone';

import { Button } from './button';
import { Choices } from './choices';
import { DayChoice } from './day-choice';
import { Field } from './field';
import { KnownFact } from './known-fact';
import { ThemedText } from './themed-text';

export const categories: Record<Direction, Category[]> = {
  IN: ['WORK_INCOME', 'OTHER_INCOME', 'LOAN_RECEIVED', 'PERSONAL_TRANSFER', 'REIMBURSEMENT'],
  OUT: ['BUSINESS_EXPENSE', 'HOUSEHOLD_EXPENSE', 'LOAN_REPAYMENT', 'PERSONAL_TRANSFER'],
};
const paymentMethods: PaymentMethod[] = ['CASH', 'UPI', 'BANK', 'OTHER'];

type Props = {
  direction: Direction;
  /** Details already known: the saved ones when correcting, or those read from a receipt. */
  initial?: Partial<RecordDetails>;
  /** Leaves the kind of money open. A receipt proves money moved, not that it was earned. */
  askCategory?: boolean;
  /** Details the receipt showed clearly. They are shown as answers instead of asked again. */
  fromReceipt?: ('paymentMethod' | 'occurredOn')[];
  suggestions?: string[];
  saveLabel: string;
  onSave: (details: RecordDetails) => Promise<void>;
  children?: ReactNode;
};

export function RecordForm({
  direction,
  initial,
  askCategory = false,
  fromReceipt = [],
  suggestions = [],
  saveLabel,
  onSave,
  children,
}: Props) {
  const styles = useStyles();
  const { t, formatDay } = useI18n();
  const [changing, setChanging] = useState<string[]>([]);
  const known = (detail: 'paymentMethod' | 'occurredOn') =>
    fromReceipt.includes(detail) && !changing.includes(detail);
  const change = (detail: string) => setChanging((now) => [...now, detail]);
  const [amount, setAmount] = useState(
    initial?.amountPaise ? editableMoney(initial.amountPaise) : ''
  );
  const [description, setDescription] = useState(initial?.description ?? '');
  const [customerName, setCustomerName] = useState(initial?.customerName ?? '');
  const [phone, setPhone] = useState(initial?.customerPhone ?? '');
  const family = useFamily((state) => state.members);
  // Money with family is never earnings, so it starts as a personal transfer.
  const [category, setCategory] = useState<Category | null>(
    () =>
      initial?.category ??
      (familyMember(family, initial?.customerName ?? null, initial?.customerPhone ?? null)
        ? 'PERSONAL_TRANSFER'
        : askCategory
          ? null
          : categories[direction][0])
  );
  const [chosenByHand, setChosenByHand] = useState(false);
  const relative = familyMember(family, customerName, phone.trim() ? parsePhone(phone) : null);

  /** A name or number typed later that turns out to be family changes the kind of money too. */
  function changePerson(name: string, number: string) {
    if (!chosenByHand && familyMember(family, name, number.trim() ? parsePhone(number) : null)) {
      setCategory('PERSONAL_TRANSFER');
    }
  }
  const [paymentMethod, setPaymentMethod] = useState(initial?.paymentMethod ?? 'CASH');
  const [occurredOn, setOccurredOn] = useState(initial?.occurredOn ?? toDay(new Date()));
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<'ready' | 'saving' | 'failed'>('ready');
  const amountBox = useRef<TextInputInstance>(null);
  const wordsBox = useRef<TextInputInstance>(null);
  const phoneBox = useRef<TextInputInstance>(null);

  const incoming = direction === 'IN';
  const amountPaise = parseMoney(amount);
  const words = description.trim();
  const customerPhone = phone.trim() ? parsePhone(phone) : null;
  const phoneWrong = phone.trim() !== '' && customerPhone === null;

  const incomplete = amountPaise === null || !words || phoneWrong || category === null;

  async function save() {
    setTried(true);
    if (incomplete) {
      // Going to the box also scrolls to it: Save is often far below what is missing.
      if (amountPaise === null) amountBox.current?.focus();
      else if (!words) wordsBox.current?.focus();
      else if (phoneWrong) phoneBox.current?.focus();
      return;
    }
    setState('saving');
    try {
      await onSave({
        amountPaise,
        occurredOn,
        description: words,
        paymentMethod,
        category,
        customerName: customerName.trim() || null,
        customerPhone,
      });
    } catch {
      setState('failed');
    }
  }

  return (
    <>
      <Field
        ref={amountBox}
        label={t('amount')}
        large
        value={amount}
        onChangeText={setAmount}
        placeholder="₹"
        keyboardType="decimal-pad"
        maxLength={16}
        autoFocus={!initial}
        error={tried && amountPaise === null ? t('amountError') : null}
      />
      <View style={styles.group}>
        <Field
          ref={wordsBox}
          label={t(incoming ? 'workDone' : 'whatFor')}
          value={description}
          onChangeText={setDescription}
          placeholder={t(incoming ? 'workExample' : 'spendExample')}
          maxLength={120}
          error={tried && !words ? t('descriptionError') : null}
        />
        {suggestions.length > 0 && !words ? (
          <View style={styles.suggestions}>
            {suggestions.map((text) => (
              <Pressable
                key={text}
                role="button"
                aria-label={text}
                onPress={() => setDescription(text)}
                style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}>
                <ThemedText variant="small" numberOfLines={1} style={styles.suggestionText}>
                  {text}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      <Field
        label={t(incoming ? 'customerName' : 'paidTo')}
        value={customerName}
        onChangeText={(text) => {
          setCustomerName(text);
          changePerson(text, phone);
        }}
        autoCapitalize="words"
        maxLength={60}
      />
      {incoming ? (
        <Field
          ref={phoneBox}
          label={t('customerPhone')}
          value={phone}
          onChangeText={(text) => {
            setPhone(text);
            changePerson(customerName, text);
          }}
          keyboardType="phone-pad"
          maxLength={16}
          error={tried && phoneWrong ? t('phoneError') : null}
        />
      ) : null}
      <Choices
        label={t('kindOfMoney')}
        hint={
          relative
            ? t('familyMatch').replace('{name}', relative.name)
            : incoming
              ? t('onlyWorkCounts')
              : undefined
        }
        value={category}
        onChange={(chosen) => {
          setChosenByHand(true);
          setCategory(chosen);
        }}
        error={tried && category === null ? t('categoryError') : null}
        options={categories[direction].map((value) => ({ value, label: t(value) }))}
      />
      {known('paymentMethod') ? (
        <KnownFact
          label={t('howPaid')}
          value={t(paymentMethod)}
          onChange={() => change('paymentMethod')}
        />
      ) : (
        <Choices
          label={t('howPaid')}
          value={paymentMethod}
          onChange={setPaymentMethod}
          options={paymentMethods.map((value) => ({ value, label: t(value) }))}
        />
      )}
      {known('occurredOn') ? (
        <KnownFact
          label={t('whichDay')}
          value={formatDay(occurredOn)}
          onChange={() => change('occurredOn')}
        />
      ) : (
        <DayChoice value={occurredOn} onChange={setOccurredOn} />
      )}
      {children}
      <View style={styles.group}>
        {state === 'failed' || (tried && incomplete) ? (
          <ThemedText role="alert" style={styles.failed}>
            {t(state === 'failed' ? 'saveFailed' : 'fixFirst')}
          </ThemedText>
        ) : null}
        <Button title={saveLabel} loading={state === 'saving'} onPress={save} />
      </View>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  group: { gap: spacing.sm },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  suggestion: {
    minHeight: touchTarget,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.brandSoft,
  },
  suggestionText: { color: colors.brand },
  pressed: { opacity: 0.7 },
  failed: { color: colors.disputed },
}));
