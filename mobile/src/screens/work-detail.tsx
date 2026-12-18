import * as Crypto from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { getWorkDetail, type WorkDetail } from '@/api/financial-history';
import { addWorkPayment } from '@/api/stage1';
import { getTrustGraph, type TrustGraph } from '@/api/stage2';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Field } from '@/components/field';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useI18n } from '@/i18n';
import { spacing } from '@/theme';
import { formatMoney, parseMoney } from '@/utils/money';
import { CustomerAcknowledgment } from './customer-acknowledgment';

export function WorkDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useSession((state) => state.session)?.token;
  return <WorkerWorkDetailScreen key={`${token ?? 'signed-out'}:${id ?? ''}`} />;
}

function WorkerWorkDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const token = useSession((state) => state.session)?.token;
  const { language } = useI18n();
  const [work, setWork] = useState<WorkDetail | null>(null);
  const [graph, setGraph] = useState<TrustGraph | null>(null);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'UPI' | 'BANK'>('CASH');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    if (!token || !id) return;
    try {
      const result = await getWorkDetail(token, id);
      if (useSession.getState().session?.token !== token) return;
      setWork(result);
      setError('');
      void getTrustGraph(token, id).then((value) => { if (useSession.getState().session?.token === token) setGraph(value); }).catch(() => { if (useSession.getState().session?.token === token) setGraph(null); });
    } catch {
      if (useSession.getState().session?.token === token) setError('Could not load this saved transaction. Try again when connected.');
    }
  }, [id, token]);
  useFocusEffect(useCallback(() => { setWork(null); setGraph(null); void refresh(); }, [refresh]));

  const settle = async () => {
    if (!token || !work || busy) return;
    const paise = parseMoney(amount);
    if (!paise || work.pending_paise == null || paise > work.pending_paise) {
      setError('Enter an amount no greater than the money still due.'); return;
    }
    setBusy(true);
    try {
      await addWorkPayment(token, work.id, {
        envelope: { clientRequestId: Crypto.randomUUID(), sourceType: 'MANUAL',
          capturedAt: new Date().toISOString(), language, contentText: 'Later payment for recorded work' },
        payment: { id: Crypto.randomUUID(), amountPaise: paise, paymentMethod: method,
          claimKind: 'RECEIPT', financialClass: 'WORK_INCOME', reportedStatus: 'REPORTED_RECEIVED',
          paidAt: new Date().toISOString() },
        allocatedPaise: paise,
      });
      setAmount('');
      await refresh();
    } catch { if (useSession.getState().session?.token === token) setError('Payment was not confirmed. Check the balance before retrying.'); }
    finally { setBusy(false); }
  };
  return <StackScreen><View style={{ gap: spacing.md }}>
    {error ? <ThemedText accessibilityRole="alert">{error}</ThemedText> : null}
    {!token ? <ThemedText>Sign in to inspect this work.</ThemedText> : null}
    {token && !work && !error ? <ThemedText>Loading saved work…</ThemedText> : null}
    {work ? <>
      <ThemedText variant="title" role="heading">{work.counterparty ?? work.description}</ThemedText>
      <ThemedText>{work.description} · {work.occupation} · {work.activity_date ?? 'date not recorded'}</ThemedText>
      <Card tone="lime"><ThemedText>Work value: {work.work_value_paise == null ? 'Unknown' : formatMoney(work.work_value_paise)}</ThemedText>
        <ThemedText>Reported received: {formatMoney(work.received_paise ?? 0)}</ThemedText>
        <ThemedText>Money still due: {work.pending_paise == null ? 'Unknown' : formatMoney(work.pending_paise)}</ThemedText>
        {(work.deductions_paise ?? 0) > 0 ? <ThemedText>Platform deductions: {formatMoney(work.deductions_paise ?? 0)}</ThemedText> : null}
        <ThemedText variant="small">{work.source} · {work.capture_status} · version {work.version}</ThemedText></Card>
      <Card><ThemedText variant="heading">Payments</ThemedText>
        {work.payments.length === 0 ? <ThemedText>No payment has been reported yet.</ThemedText> : work.payments.map((payment) =>
          <View key={payment.id} style={{ paddingVertical: spacing.xs }}>
            <ThemedText>{formatMoney(payment.allocated_paise)} · {payment.method} · {payment.claim_kind}</ThemedText>
            <ThemedText variant="small">{payment.paid_at?.slice(0, 10) ?? 'Date unknown'} · {payment.status}</ThemedText>
            {payment.source === 'WHATSAPP' ? <ThemedText variant="small">Received through WhatsApp capture</ThemedText> : null}
            {payment.reference ? <ThemedText variant="small">Reference: {payment.reference}</ThemedText> : null}
            {token && payment.allocated_paise > 0 && payment.status === 'REPORTED_RECEIVED' &&
              !/DELIVERY|PLATFORM/i.test(work.occupation ?? '') ?
              <CustomerAcknowledgment token={token} workId={work.id} payment={payment}
                language={language} onResponse={refresh} /> : null}
          </View>)}</Card>
      {work.pending_paise != null && work.pending_paise > 0 ? <Card><ThemedText variant="heading">Collect money still due</ThemedText>
        <Field label="Payment received (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {(['CASH','UPI','BANK'] as const).map((choice) => <Button key={choice} variant={method === choice ? 'secondary' : 'quiet'}
            title={choice} onPress={() => setMethod(choice)} />)}
        </View><Button title="Save payment" loading={busy} onPress={() => void settle()} /></Card> : null}
      <Card><ThemedText variant="heading">Records supporting this work</ThemedText>
        {work.evidence.length === 0 ? <ThemedText>No receipt attached yet.</ThemedText> : work.evidence.map((item) =>
          <ThemedText key={item.id}>{item.file_name} · {item.target_type === 'PAYMENT_CLAIM' ? 'payment' : 'work'} · {item.created_at.slice(0, 10)}</ThemedText>)}
        <Button variant="secondary" title="Attach receipt" onPress={() => router.push({ pathname: '/stage2-evidence', params: { workId: work.id, claimVersion: String(work.version) } })} /></Card>
      <Card><ThemedText variant="heading">Customer response</ThemedText>
        {/DELIVERY|PLATFORM/i.test(work.occupation ?? '') ?
          <ThemedText>Platform settlements are supported by platform records and payout evidence. A customer payment QR is not appropriate here.</ThemedText> :
          work.payments.some((payment) => payment.allocated_paise > 0 && payment.status === 'REPORTED_RECEIVED') ?
            <><ThemedText variant="small">Request confirmation beside the payment above. Each response applies to that payment only.</ThemedText>
              {token ? <CustomerAcknowledgment token={token} workId={work.id} language={language}
                onResponse={refresh} readOnly /> : null}</> :
            token ? <CustomerAcknowledgment token={token} workId={work.id} language={language}
              onResponse={refresh} /> : null}
        <ThemedText variant="small">A customer response supports your record; it does not independently prove payment.</ThemedText></Card>
      <Card><ThemedText variant="heading">Activity and assessment</ThemedText>
        {graph?.nodes.filter((node) => node.type === 'INTEGRITY_FINDING').map((node) => <ThemedText key={node.id} accessibilityRole="alert">Please check: {node.detail ?? node.label}</ThemedText>)}
        {graph?.activity?.map((event) => <ThemedText key={`${event.kind}-${event.record_id}`} variant="small">{event.at.slice(0, 10)} · {event.detail}</ThemedText>)}
        {!graph ? <ThemedText variant="small">Assessment may still be processing.</ThemedText> : null}
        <Button variant="secondary" title="View TrustGraph" onPress={() => router.push({ pathname: '/stage2-graph', params: { workId: work.id } })} />
        <Button variant="quiet" title="Open Income Inbox" onPress={() => router.push('/inbox')} /></Card>
    </> : null}
    <Button variant="quiet" title="Refresh transaction" onPress={() => void refresh()} />
  </View></StackScreen>;
}
