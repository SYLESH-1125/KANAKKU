import * as Crypto from 'expo-crypto';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { getWorkDetail, type WorkDetail } from '@/api/financial-history';
import { siteUrl } from '@/api/base-url';
import { addWorkPayment, createConfirmationLink, createPaymentConfirmationLink, getConfirmationStatus, type ConfirmationStatus } from '@/api/stage1';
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
  const [link, setLink] = useState('');
  const [linkScope, setLinkScope] = useState('');
  const [linkExpiry, setLinkExpiry] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationStatus | null>(null);
  const refresh = useCallback(async () => {
    if (!token || !id) return;
    try {
      const result = await getWorkDetail(token, id);
      if (useSession.getState().session?.token !== token) return;
      setWork(result);
      setError('');
      void getTrustGraph(token, id).then((value) => { if (useSession.getState().session?.token === token) setGraph(value); }).catch(() => { if (useSession.getState().session?.token === token) setGraph(null); });
      void getConfirmationStatus(token, id).then((value) => { if (useSession.getState().session?.token === token) setConfirmation(value); }).catch(() => { if (useSession.getState().session?.token === token) setConfirmation(null); });
    } catch {
      if (useSession.getState().session?.token === token) setError('Could not load this saved transaction. Try again when connected.');
    }
  }, [id, token]);
  useFocusEffect(useCallback(() => { setWork(null); setGraph(null); setLink(''); setConfirmation(null); void refresh(); }, [refresh]));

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
  const acknowledge = async (paymentId?: string, paymentAmount?: number) => {
    if (!token || !work || busy) return;
    setBusy(true);
    try { const result = paymentId
      ? await createPaymentConfirmationLink(token, work.id, paymentId, language)
      : await createConfirmationLink(token, work.id, language);
      if (useSession.getState().session?.token !== token) return;
      setLink(`${siteUrl()}${result.path}`);
      setLinkScope(paymentId ? `Payment of ${formatMoney(paymentAmount ?? 0)}` : `Complete work worth ${work.work_value_paise == null ? 'an unknown amount' : formatMoney(work.work_value_paise)}`);
      setLinkExpiry(result.expiresAt);
      setError(''); }
    catch { if (useSession.getState().session?.token === token) setError('Could not create the customer link.'); }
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
            {payment.reference ? <ThemedText variant="small">Reference: {payment.reference}</ThemedText> : null}
            <Button variant="quiet" title="Ask customer about this payment" loading={busy} onPress={() => void acknowledge(payment.id, payment.allocated_paise)} />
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
        <ThemedText variant="small">Ask about the complete work here, or choose one payment above.</ThemedText>
        <ThemedText variant="small">Response: {confirmation?.response?.replaceAll('_', ' ') ?? confirmation?.status?.replaceAll('_', ' ') ?? 'Not requested'}</ThemedText>
        <Button variant="secondary" title="Ask customer about complete work" loading={busy} onPress={() => void acknowledge()} />
        {link ? <View style={{ alignItems: 'center', gap: spacing.sm }}><QRCode value={link} size={180} />
          <ThemedText variant="bodyStrong">{linkScope}</ThemedText>
          <ThemedText variant="small">Expires {new Date(linkExpiry).toLocaleString()}</ThemedText>
          <ThemedText selectable variant="small">{link}</ThemedText>
          <Button variant="quiet" title="Share link" onPress={() => void Share.share({ message: link })} /></View> : null}
        <Button variant="quiet" title="Refresh customer response" onPress={() => void refresh()} />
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
