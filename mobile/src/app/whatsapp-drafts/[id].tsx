import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { useSession } from '@/account/session';
import { getIncomeStreams, getOccupationTemplates, getReceivables, createIncomeStream,
  type IncomeStream, type OccupationTemplate, type Receivable } from '@/api/stage1';
import { confirmWhatsAppDraft, discardWhatsAppDraft, getWhatsAppDraft, updateWhatsAppDraft,
  type WhatsAppDraft } from '@/api/whatsapp-drafts';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Choices } from '@/components/choices';
import { Field } from '@/components/field';
import { Icon } from '@/components/icon';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';
import { formatMoney, parseMoney } from '@/utils/money';

export default function WhatsAppDraftReview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useSession((state) => state.session?.token);
  return <WorkerDraftReview key={`${token ?? 'signed-out'}:${id ?? ''}`} token={token} id={id} />;
}

function WorkerDraftReview({ token, id }: { token?: string; id?: string }) {
  const [draft, setDraft] = useState<WhatsAppDraft | null>(null);
  const [streams, setStreams] = useState<IncomeStream[]>([]);
  const [templates, setTemplates] = useState<OccupationTemplate[]>([]);
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [streamId, setStreamId] = useState('');
  const [occupation, setOccupation] = useState('TAILOR');
  const [mode, setMode] = useState<'NEW' | 'SETTLEMENT'>('NEW');
  const [settlementId, setSettlementId] = useState('');
  const [workValue, setWorkValue] = useState('');
  const [customer, setCustomer] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'UPI' | 'BANK' | 'OTHER'>('CASH');
  const [category, setCategory] = useState('WORK_INCOME');
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const [savedWorkId, setSavedWorkId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useFocusEffect(useCallback(() => {
    if (!token || !id) return;
    let live = true;
    setProblem('');
    void Promise.all([getWhatsAppDraft(token, id), getIncomeStreams(token),
      getOccupationTemplates(token), getReceivables(token)]).then(([entry, income, registry, due]) => {
      if (!live || useSession.getState().session?.token !== token) return;
      setDraft(entry); setStreams(income); setTemplates(registry); setReceivables(due);
      if (entry.status === 'SAVED') { setSaved(true); return; }
      setCustomer(entry.customerName || ''); setDescription(entry.description || '');
      setAmount(entry.amountPaise == null ? '' : String(entry.amountPaise / 100));
      setMethod(entry.paymentMethod === 'UPI' || entry.paymentMethod === 'BANK' || entry.paymentMethod === 'OTHER'
        ? entry.paymentMethod : 'CASH');
      setCategory(entry.category || 'WORK_INCOME');
      setDirection(entry.direction === 'OUT' ? 'OUT' : 'IN');
      const hint = entry.suggestedOccupationCode;
      const matched = income.filter((item) => item.occupationCode === hint);
      setStreamId(matched.length === 1 ? matched[0].id : hint ? '' : income.length === 1 ? income[0].id : '');
      setOccupation(hint || registry[0]?.code || 'TAILOR');
    }).catch(() => { if (live) setProblem('Could not load this draft. Check the backend and try again.'); });
    return () => { live = false; };
  }, [token, id]));

  async function addOccupation() {
    if (!token) return;
    const template = templates.find((item) => item.code === occupation);
    if (!template) return;
    setBusy(true); setProblem('');
    try {
      const existing = streams.find((item) => item.occupationCode === occupation);
      const made = existing || await createIncomeStream(token, occupation, template.label);
      if (!existing) setStreams((previous) => [...previous, made]);
      setStreamId(made.id);
    } catch { setProblem('Could not set up this occupation. Try again.'); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!token || !id || !draft || busy) return;
    const amountPaise = parseMoney(amount);
    if (!amountPaise) { setProblem('Enter the amount you actually received or spent.'); return; }
    if (!description.trim() || !category) { setProblem('Add a description and financial category.'); return; }
    const workPaise = workValue.trim() ? parseMoney(workValue) : null;
    if (workValue.trim() && !workPaise) { setProblem('Enter a valid work value, or leave it unknown.'); return; }
    if (category === 'WORK_INCOME' && mode === 'NEW' && workPaise && workPaise < amountPaise) {
      setProblem('The total work value cannot be less than the payment received.'); return;
    }
    if (category === 'WORK_INCOME' && mode === 'NEW' && !streamId) {
      setProblem('Choose or add the occupation for this work first.'); return;
    }
    if (category === 'WORK_INCOME' && mode === 'SETTLEMENT' && !settlementId) {
      setProblem('Choose the earlier work that this payment settles.'); return;
    }
    const selectedBalance = receivables.find((item) => item.workEventId === settlementId);
    if (category === 'WORK_INCOME' && mode === 'SETTLEMENT' && selectedBalance?.outstandingPaise != null &&
        amountPaise > selectedBalance.outstandingPaise) {
      setProblem('The payment is greater than the money still due for that work.'); return;
    }
    setBusy(true); setProblem('');
    try {
      await updateWhatsAppDraft(token, id, {
        amountPaise, customerName: customer.trim() || null,
        description: description.trim(), paymentMethod: method, category,
        direction: category === 'BUSINESS_EXPENSE' || category === 'HOUSEHOLD_EXPENSE' || category === 'LOAN_REPAYMENT' ? 'OUT'
          : category === 'PERSONAL_TRANSFER' ? direction : 'IN',
      });
      const result = await confirmWhatsAppDraft(token, id, {
        incomeStreamId: category === 'WORK_INCOME' && mode === 'NEW' ? streamId : null,
        workValuePaise: category === 'WORK_INCOME' && mode === 'NEW' ? workPaise : null,
        settlementWorkId: category === 'WORK_INCOME' && mode === 'SETTLEMENT' ? settlementId : null,
      });
      if (useSession.getState().session?.token === token) {
        setSavedWorkId(result.workEventId);
        setSaved(true);
      }
    } catch {
      if (useSession.getState().session?.token === token) {
        try {
          const latest = await getWhatsAppDraft(token, id);
          if (latest.status === 'SAVED') { setSaved(true); return; }
        } catch { /* Keep the original recoverable failure state. */ }
        setProblem('Could not confirm the save. Check History before trying again. Your draft remains available if it was not saved.');
      }
    }
    finally { setBusy(false); }
  }

  async function discard() {
    if (!token || !id) return;
    setBusy(true);
    try { await discardWhatsAppDraft(token, id); router.replace('/inbox'); }
    catch { setProblem('Could not discard the draft. Try again.'); setBusy(false); }
  }

  return <StackScreen><View style={{ gap: spacing.md }}>
    <ThemedText variant="title" role="heading">Review WhatsApp draft</ThemedText>
    {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
    {!draft && !problem ? <ThemedText>Loading saved draft…</ThemedText> : null}
    {draft && saved ? <Card>
      <ThemedText variant="heading">Financial entry saved</ThemedText>
      <ThemedText>The draft is no longer pending. Home and History will show the server record.</ThemedText>
      {savedWorkId ? <Button title="View transaction" onPress={() => router.replace({ pathname: '/work/[id]', params: { id: savedWorkId } })} /> : null}
      <Button variant="secondary" title="View History" onPress={() => router.replace('/history')} />
      <Button variant="quiet" title="Return Home" onPress={() => router.replace('/')} />
    </Card> : draft ? <>
      <Card><View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}><Icon name="message" size={24} />
        <ThemedText variant="bodyStrong">WhatsApp · received {new Date(draft.receivedAt).toLocaleString()}</ThemedText></View>
        <ThemedText variant="small">This is a draft. It has not increased your recorded income.</ThemedText>
        {draft.missingFields.map((item) => <ThemedText key={item} variant="small">Check: {item}</ThemedText>)}
      </Card>
      <Field label="Customer" value={customer} onChangeText={setCustomer} />
      <Field label="Work or money description" value={description} onChangeText={setDescription} />
      <Field label="Amount received or spent (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Choices label="Payment method" value={method} onChange={setMethod}
        options={(['CASH', 'UPI', 'BANK', 'OTHER'] as const).map((value) => ({ value, label: value }))} />
      <Choices label="What kind of money is this?" value={category} onChange={setCategory}
        options={[{ value: 'WORK_INCOME', label: 'Earned from work' },
          { value: 'OTHER_INCOME', label: 'Other income' },
          { value: 'BUSINESS_EXPENSE', label: 'Business expense' },
          { value: 'HOUSEHOLD_EXPENSE', label: 'Personal expense' },
          { value: 'PERSONAL_TRANSFER', label: 'Transfer or deposit, not income' },
          { value: 'LOAN_RECEIVED', label: 'Borrowed money' },
          { value: 'LOAN_REPAYMENT', label: 'Loan repayment' },
          { value: 'REIMBURSEMENT', label: 'Reimbursement' }]} />
      {category === 'PERSONAL_TRANSFER' ? <Choices label="Money direction" value={direction} onChange={setDirection}
        options={[{ value: 'IN', label: 'Came in' }, { value: 'OUT', label: 'Went out' }]} /> : null}
      {category === 'WORK_INCOME' ? <Card>
        <ThemedText variant="heading">Connect this payment to work</ThemedText>
        <Choices label="What is this payment for?" value={mode} onChange={setMode}
          options={[{ value: 'NEW', label: 'New work' }, { value: 'SETTLEMENT', label: 'Money due from earlier work' }]} />
        {mode === 'NEW' ? <>
          <Choices label="Occupation" value={streamId} onChange={setStreamId}
            options={streams.map((item) => ({ value: item.id, label: item.label }))} />
          {!streamId ? <>
            <ThemedText variant="small">Suggested: {templates.find((item) => item.code === draft.suggestedOccupationCode)?.label || 'choose your occupation'}. Add it without losing this draft.</ThemedText>
            <Choices label="Add occupation" value={occupation} onChange={setOccupation}
              options={templates.map((item) => ({ value: item.code, label: item.label }))} />
            <Button variant="secondary" title="Add this occupation" loading={busy} onPress={() => void addOccupation()} />
          </> : null}
          <Field label="Total work value (₹), if known" value={workValue} onChangeText={setWorkValue} keyboardType="decimal-pad" />
          <ThemedText variant="small">Leave work value blank if the message only establishes a payment. No unpaid balance will be invented.</ThemedText>
        </> : <>
          <Choices label="Earlier work with money still due" value={settlementId} onChange={setSettlementId}
            options={receivables.map((item) => ({ value: item.workEventId,
              label: `${item.counterpartyName || item.description} · ${item.outstandingPaise == null ? 'balance unknown' : formatMoney(item.outstandingPaise) + ' due'}` }))} />
          {receivables.length === 0 ? <ThemedText>No earlier work with money due was found for this worker.</ThemedText> : null}
        </>}
      </Card> : null}
      <Button title="Confirm and save" loading={busy} onPress={() => void save()} />
      {!discardPrompt ? <Button variant="quiet" title="Discard draft" onPress={() => setDiscardPrompt(true)} /> :
        <Card><ThemedText>Discard this unsaved WhatsApp draft?</ThemedText>
          <Button variant="danger" title="Yes, discard" loading={busy} onPress={() => void discard()} />
          <Button variant="quiet" title="Keep draft" onPress={() => setDiscardPrompt(false)} /></Card>}
    </> : null}
  </View></StackScreen>;
}
