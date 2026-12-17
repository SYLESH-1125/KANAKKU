import * as Crypto from 'expo-crypto';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import {
  createExpenseCapture,
  createMovementCapture,
  getIncomeStreams,
  type ExpenseCapture,
  type IncomeStream,
  type MovementCapture,
  type SimpleCaptureResult,
} from '@/api/stage1';
import { Button } from '@/components/button';
import { Chips } from '@/components/chips';
import { DemoDataNotice } from '@/components/demo-data-notice';
import { Field } from '@/components/field';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useSession } from '@/account/session';
import { useI18n } from '@/i18n';

type Pending = { kind: 'EXPENSE'; body: ExpenseCapture } | { kind: 'MOVEMENT'; body: MovementCapture };
const money = (value: string) => {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const rupees = Number(value);
  return Number.isFinite(rupees) && rupees > 0 && rupees <= 1_000_000 ? Math.round(rupees * 100) : null;
};

export function Stage1OtherCapture() {
  const router = useRouter();
  const token = useSession((state) => state.session)?.token;
  const { language } = useI18n();
  const [kind, setKind] = useState<'EXPENSE' | 'MOVEMENT'>('EXPENSE');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('MATERIALS');
  const [direction, setDirection] = useState<'IN' | 'OUT'>('OUT');
  const [method, setMethod] = useState<'CASH' | 'UPI' | 'BANK' | 'OTHER' | 'UNKNOWN'>('CASH');
  const [streams, setStreams] = useState<IncomeStream[]>([]);
  const [streamId, setStreamId] = useState('');
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [problem, setProblem] = useState('');
  const [result, setResult] = useState<SimpleCaptureResult | null>(null);
  const pending = useRef<Pending | null>(null);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    getIncomeStreams(token).then((rows) => {
      if (alive) {
        setStreams(rows);
        setStreamId(rows[0]?.id ?? '');
      }
    }).catch(() => alive && setStreams([]));
    return () => { alive = false; };
  }, [token]);

  function makePending(): Pending {
    const envelope = {
      clientRequestId: Crypto.randomUUID(),
      sourceType: 'MANUAL' as const,
      capturedAt: new Date().toISOString(),
      language,
      contentText: description.trim() || undefined,
    };
    if (kind === 'EXPENSE') {
      return {
        kind,
        body: {
          envelope,
          ...(streamId ? { incomeStreamId: streamId } : {}),
          amountPaise: money(amount)!,
          category,
          description: description.trim(),
          paymentMethod: method,
        },
      };
    }
    return {
      kind,
      body: {
        envelope,
        direction,
        amountPaise: money(amount)!,
        category: category as MovementCapture['category'],
        description: description.trim() || undefined,
      },
    };
  }

  async function save() {
    if (!token || !money(amount) || (kind === 'EXPENSE' && !description.trim())) return;
    setBusy(true);
    setProblem('');
    try {
      pending.current ??= makePending();
      const saved = pending.current.kind === 'EXPENSE'
        ? await createExpenseCapture(token, pending.current.body)
        : await createMovementCapture(token, pending.current.body);
      setResult(saved);
      pending.current = null;
      setRetrying(false);
    } catch {
      setRetrying(true);
      setProblem('Could not save. Retry will use the same request ID, or return to the form later.');
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return <StackScreen><ThemedText>Sign in to record a financial item.</ThemedText><Button title="Sign in" onPress={() => router.push('/login')} /></StackScreen>;
  }

  return (
    <StackScreen>
      <DemoDataNotice />
      <ThemedText variant="heading">Record a business expense or money movement</ThemedText>
      <ThemedText>Expenses and transfers are saved separately; they are not added to work receipts.</ThemedText>
      <Chips label="Record type" value={kind} onChange={(next) => !retrying && setKind(next)} options={[
        { value: 'EXPENSE', label: 'Business expense' }, { value: 'MOVEMENT', label: 'Money movement' },
      ]} />
      <Field label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" editable={!retrying} />
      {kind === 'EXPENSE' ? (
        <>
          <Chips label="Expense category" value={category} onChange={(next) => !retrying && setCategory(next)} options={[
            { value: 'MATERIALS', label: 'Materials' }, { value: 'FUEL', label: 'Fuel' },
            { value: 'REPAIR', label: 'Repair' }, { value: 'PLATFORM_CHARGES', label: 'Platform charges' },
            { value: 'OTHER', label: 'Other' },
          ]} />
          {streams.length ? <Chips label="Income stream" value={streamId} onChange={(next) => !retrying && setStreamId(next)} options={streams.map((row) => ({ value: row.id, label: row.label }))} /> : null}
          <Field label="What was this expense for?" value={description} onChangeText={setDescription} maxLength={120} editable={!retrying} />
          <Chips label="Payment method" value={method} onChange={(next) => !retrying && setMethod(next)} options={[
            { value: 'CASH', label: 'Cash' }, { value: 'UPI', label: 'UPI' }, { value: 'BANK', label: 'Bank' },
          ]} />
        </>
      ) : (
        <>
          <Chips label="Direction" value={direction} onChange={(next) => !retrying && setDirection(next)} options={[
            { value: 'IN', label: 'Money came in' }, { value: 'OUT', label: 'Money went out' },
          ]} />
          <Chips label="Movement type" value={category} onChange={(next) => !retrying && setCategory(next)} options={[
            { value: 'PERSONAL_TRANSFER', label: 'Personal transfer' }, { value: 'OWN_TRANSFER', label: 'Own account transfer' },
            { value: 'CASH_DEPOSIT', label: 'Cash deposit' }, { value: 'CASH_WITHDRAWAL', label: 'Cash withdrawal' },
            { value: 'LOAN', label: 'Loan' }, { value: 'REFUND', label: 'Refund' },
            { value: 'COLLECTED_FOR_OTHER', label: 'Collected for someone else' }, { value: 'UNKNOWN', label: 'Unknown' },
          ]} />
          <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={120} editable={!retrying} />
        </>
      )}
      <ThemedText>Reported record · not independently verified</ThemedText>
      <Button title={result ? 'Record another' : retrying ? 'Retry same record' : 'Save record'} onPress={() => {
        if (result) { setResult(null); setAmount(''); setDescription(''); setRetrying(false); return; }
        void save();
      }} loading={busy} disabled={!result && (!money(amount) || (kind === 'EXPENSE' && !description.trim()))} />
      {result ? <ThemedText>Saved. Stage 2 event {result.outboxEventId} is awaiting assessment.</ThemedText> : null}
      {problem ? <ThemedText role="alert">{problem}</ThemedText> : null}
    </StackScreen>
  );
}
