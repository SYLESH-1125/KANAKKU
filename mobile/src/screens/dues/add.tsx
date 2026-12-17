import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';

import { Button } from '@/components/button';
import { DayChoice } from '@/components/day-choice';
import { Field } from '@/components/field';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { addDue } from '@/db/dues';
import { useI18n } from '@/i18n';
import { useColors } from '@/theme';
import type { Day } from '@/utils/dates';
import { parseMoney } from '@/utils/money';
import { parsePhone } from '@/utils/phone';

/** Writes down money a customer will pay later. */
export function AddDueScreen() {
  const colors = useColors();
  const { t } = useI18n();
  const db = useSQLiteContext();
  const router = useRouter();
  const [id] = useState(() => Crypto.randomUUID());
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [work, setWork] = useState('');
  const [phone, setPhone] = useState('');
  const [dueOn, setDueOn] = useState<Day | null>(null);
  const [state, setState] = useState<'ready' | 'tried' | 'saving' | 'failed'>('ready');

  const paise = parseMoney(amount);
  const customerPhone = phone.trim() ? parsePhone(phone) : null;
  const phoneWrong = phone.trim() !== '' && customerPhone === null;
  const tried = state !== 'ready';

  async function save() {
    if (!name.trim() || !work.trim() || paise === null || phoneWrong) return setState('tried');
    setState('saving');
    try {
      await addDue(db, {
        id,
        customerName: name.trim(),
        customerPhone,
        description: work.trim(),
        amountPaise: paise,
        dueOn,
      });
      router.back();
    } catch {
      setState('failed');
    }
  }

  return (
    <StackScreen>
      <Field
        label={t('dueWho')}
        value={name}
        onChangeText={setName}
        maxLength={60}
        error={tried && !name.trim() ? t('dueWhoError') : null}
      />
      <Field
        large
        label={t('amount')}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="500"
        error={tried && paise === null ? t('amountError') : null}
      />
      <Field
        label={t('whatFor')}
        value={work}
        onChangeText={setWork}
        maxLength={120}
        placeholder={t('workExample')}
        error={tried && !work.trim() ? t('descriptionError') : null}
      />
      <DayChoice optional ahead label={t('dueWhen')} value={dueOn} onChange={setDueOn} />
      <Field
        label={t('customerPhone')}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        error={tried && phoneWrong ? t('phoneError') : null}
      />
      {state === 'failed' ? (
        <ThemedText role="alert" style={{ color: colors.disputed }}>
          {t('saveFailed')}
        </ThemedText>
      ) : null}
      <Button title={t('save')} loading={state === 'saving'} onPress={save} />
      <ThemedText variant="small">{t('dueNote')}</ThemedText>
    </StackScreen>
  );
}
