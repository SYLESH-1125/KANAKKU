import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { RecordForm } from '@/components/record-form';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { addRecord, listRecords, type RecordDetails } from '@/db/records';
import { useI18n } from '@/i18n';
import { useFamily } from '@/profile/family';
import { toDay } from '@/utils/dates';
import { readPaymentMessage, splitMessages, type PaymentMessage } from '@/utils/payment-message';

import { useOpenAfterSave } from '../after-save';
import { buildTimeline, isSaved, type Timeline, type TimelineItem } from './timeline';
import { TimelineView } from './timeline-view';

type Chosen = { payment: PaymentMessage; twin: boolean };

/**
 * Bank, UPI or WhatsApp payment messages, pasted by the worker. One message opens straight away;
 * several become a timeline to go through. KANAKKU never reads the inbox, and the pasted text is
 * not kept.
 */
export function AddMessage() {
  const { t } = useI18n();
  const db = useSQLiteContext();
  const openAfterSave = useOpenAfterSave();
  const [text, setText] = useState('');
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [unclear, setUnclear] = useState(false);

  async function makeTimeline() {
    const records = await listRecords(db);
    const made = buildTimeline(text, records, useFamily.getState().members, toDay(new Date()));
    setTimeline(made);
    return made;
  }

  async function read() {
    const today = toDay(new Date());
    if (splitMessages(text).length > 1) {
      const made = await makeTimeline();
      setUnclear(made.days.length === 0);
      if (made.days.length === 0) setTimeline(null);
      return;
    }
    const payment = readPaymentMessage(text, today);
    setUnclear(payment === null);
    if (!payment) return;
    const records = await listRecords(db);
    const occurredOn = payment.occurredOn ?? today;
    choose({ ...payment, occurredOn }, isSaved({ ...payment, occurredOn }, records));
  }

  function choose(payment: PaymentMessage, twin: boolean) {
    setChosen({
      payment: { ...payment, occurredOn: payment.occurredOn ?? toDay(new Date()) },
      twin,
    });
  }

  if (chosen) {
    const { payment, twin } = chosen;
    const { direction, reference } = payment;
    async function save(details: RecordDetails) {
      const id = Crypto.randomUUID();
      const notes = reference ? `${t('bankReference')}: ${reference}` : null;
      await addRecord(db, { id, direction, details: { ...details, notes } });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (timeline) {
        await makeTimeline();
        setChosen(null);
      } else {
        openAfterSave(id, direction, details);
      }
    }
    return (
      <StackScreen>
        <ThemedText variant="title" role="heading">
          {t(direction === 'IN' ? 'moneyIn' : 'moneyOut')}
        </ThemedText>
        <ThemedText>{t('messageCheck')}</ThemedText>
        {twin ? (
          <Card tone="yellow">
            <ThemedText role="alert">{t('messageTwin')}</ThemedText>
          </Card>
        ) : null}
        <RecordForm
          direction={direction}
          askCategory
          initial={{
            amountPaise: payment.amountPaise,
            occurredOn: payment.occurredOn ?? undefined,
            paymentMethod: payment.paymentMethod,
            customerName: payment.name,
          }}
          saveLabel={t('save')}
          onSave={save}
        />
        <Button
          variant="quiet"
          title={t(timeline ? 'smsBack' : 'messageOther')}
          onPress={() => setChosen(null)}
        />
      </StackScreen>
    );
  }

  if (timeline) {
    return (
      <StackScreen>
        <TimelineView
          timeline={timeline}
          onOpen={(item: TimelineItem) => choose(item.payment, item.saved)}
        />
        <Button
          variant="quiet"
          title={t('smsOther')}
          onPress={() => {
            setTimeline(null);
            setText('');
          }}
        />
        <ThemedText variant="small">{t('messagePrivacy')}</ThemedText>
      </StackScreen>
    );
  }

  return (
    <StackScreen>
      <ThemedText>{t('messageIntro')}</ThemedText>
      <Field
        label={t('messageLabel')}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={20_000}
        placeholder={t('messageExample')}
        hint={t('smsManyHint')}
        error={unclear ? t('messageUnclear') : null}
      />
      <Button title={t('messageRead')} disabled={!text.trim()} onPress={read} />
      <ThemedText variant="small">{t('messagePrivacy')}</ThemedText>
    </StackScreen>
  );
}
