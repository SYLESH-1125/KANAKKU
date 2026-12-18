import * as Crypto from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import {
  createIncomeStream,
  createConfirmationLink,
  addWorkPayment,
  createWorkCapture,
  attachEvidence,
  getIncomeStreams,
  getOccupationTemplates,
  getServices,
  getReceivables,
  getConfirmationStatus,
  type IncomeStream,
  type InterpretTextResponse,
  type Receivable,
  type EvidenceAttachResult,
  type ConfirmationStatus,
  type OccupationTemplate,
  type WorkerService,
  type WorkCapture,
  type WorkCaptureResult,
} from '@/api/stage1';
import { VoiceCapture } from './voice-capture';
import { siteUrl } from '@/api/base-url';
import { ApiError } from '@/api/client';
import { Button } from '@/components/button';
import { DemoDataNotice } from '@/components/demo-data-notice';
import { Chips } from '@/components/chips';
import { Field } from '@/components/field';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import {
  getPendingStage1Captures,
  getStage1Captures,
  markStage1CaptureFailed,
  markStage1CaptureSynced,
  readStage1Capture,
  saveStage1Capture,
  type Stage1CaptureRow,
} from '@/db/stage1-capture';
import { useI18n } from '@/i18n';
import { useSession } from '@/account/session';
import { makeStyles, spacing } from '@/theme';

function amountPaise(value: string): number | undefined {
  if (!value.trim()) return undefined;
  if (!/^\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?$|^\d+(?:\.\d{1,2})?$/.test(value.trim())) return undefined;
  const amount = Number(value.replaceAll(',', '').trim());
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return undefined;
  return Math.round(amount * 100);
}

function validDay(value: string): string | undefined {
  if (!value.trim()) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value
    ? undefined
    : value;
}

/** Manual Stage 1 vertical slice: occupation → work → split receipts → durable claim. */
export function Stage1Capture() {
  const workerId = useSession((state) => state.session?.workerId);
  return <WorkerStage1Capture key={workerId ?? 'signed-out'} />;
}

function WorkerStage1Capture() {
  const styles = useStyles();
  const { t, language } = useI18n();
  const router = useRouter();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const db = useSQLiteContext();
  const session = useSession((state) => state.session);
  const token = session?.token;
  const workerId = session?.workerId;
  const [templates, setTemplates] = useState<OccupationTemplate[]>([]);
  const [streams, setStreams] = useState<IncomeStream[]>([]);
  const [services, setServices] = useState<WorkerService[]>([]);
  const [occupation, setOccupation] = useState('TAILOR');
  const [streamLabel, setStreamLabel] = useState('');
  const [showNewStream, setShowNewStream] = useState(false);
  const [streamId, setStreamId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [customer, setCustomer] = useState('');
  const [quantity, setQuantity] = useState('');
  const [voiceDraft, setVoiceDraft] = useState<{ transcript: string; interpretation: InterpretTextResponse } | null>(null);
  const [voiceReviewed, setVoiceReviewed] = useState(false);
  const [completionStatus, setCompletionStatus] = useState<WorkCapture['completionStatus']>('UNKNOWN');
  const [agreed, setAgreed] = useState('');
  const [payments, setPayments] = useState<{ id: string; method: WorkCapture['payments'][number]['paymentMethod']; amount: string }[]>([
    { id: Crypto.randomUUID(), method: 'CASH', amount: '' },
    { id: Crypto.randomUUID(), method: 'UPI', amount: '' },
  ]);
  const [workDate, setWorkDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [queue, setQueue] = useState<Stage1CaptureRow[]>([]);
  const [result, setResult] = useState<WorkCaptureResult | null>(null);
  const [evidenceResult, setEvidenceResult] = useState<EvidenceAttachResult | null>(null);
  const [confirmationUrl, setConfirmationUrl] = useState('');
  const [confirmationExpiresAt, setConfirmationExpiresAt] = useState('');
  const [confirmationWorkId, setConfirmationWorkId] = useState('');
  const [confirmationStatus, setConfirmationStatus] = useState<ConfirmationStatus | null>(null);
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [settleWorkId, setSettleWorkId] = useState('');
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMethod, setSettleMethod] = useState<'CASH' | 'UPI'>('CASH');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const refreshQueue = useCallback(async () => {
    if (!workerId) return;
    const rows = await getStage1Captures(db, workerId);
    if (useSession.getState().session?.workerId === workerId) setQueue(rows);
  }, [db, workerId]);

  const refreshReceivables = useCallback(async () => {
    if (!token) return;
    const rows = await getReceivables(token);
    if (useSession.getState().session?.token === token) setReceivables(rows);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    Promise.all([getOccupationTemplates(token), getIncomeStreams(token)])
      .then(([nextTemplates, nextStreams]) => {
        if (!alive) return;
        setTemplates(nextTemplates);
        setStreams(nextStreams);
        setOccupation(nextTemplates[0]?.code ?? 'TAILOR');
        setStreamId(nextStreams[0]?.id ?? '');
      })
      .catch(() => alive && setProblem(t('stage1Error')));
    return () => {
      alive = false;
    };
  }, [token, t]);

  useEffect(() => {
    if (!token || !streamId) return;
    let alive = true;
    getServices(token, streamId)
      .then((rows) => alive && setServices(rows))
      .catch(() => alive && setServices([]));
    return () => {
      alive = false;
    };
  }, [token, streamId]);

  useEffect(() => {
    if (!workerId) return;
    let alive = true;
    getStage1Captures(db, workerId)
      .then((rows) => { if (alive) setQueue(rows); })
      .catch(() => { if (alive) setQueue([]); });
    return () => { alive = false; };
  }, [db, workerId]);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    getReceivables(token)
      .then((rows) => alive && setReceivables(rows))
      .catch(() => alive && setReceivables([]));
    return () => {
      alive = false;
    };
  }, [token]);

  const totalPaise = amountPaise(agreed);
  const paymentPaise = payments.map((payment) => amountPaise(payment.amount));
  const receivedPaise = paymentPaise.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const overflow = totalPaise !== undefined && receivedPaise > totalPaise;
  const invalidMoney = [agreed, ...payments.map((payment) => payment.amount)].some((value) => value.trim() && amountPaise(value) === undefined);
  const invalidDates = (workDate.trim() && !validDay(workDate)) || (dueDate.trim() && !validDay(dueDate));
  const selectedService = services.find((service) => service.id === serviceId && service.incomeStreamId === streamId);
  const chosenService = serviceName.trim() || selectedService?.label || '';
  const canSave = Boolean(streamId && chosenService && (totalPaise !== undefined || receivedPaise > 0) && !overflow && !invalidMoney && !invalidDates && (!voiceDraft || voiceReviewed));
  const markVoiceDraftEdited = () => {
    if (voiceDraft) setVoiceReviewed(false);
  };

  async function addStream() {
    if (!token || !streamLabel.trim()) return;
    setBusy(true);
    setProblem('');
    try {
      const stream = await createIncomeStream(token, occupation, streamLabel.trim());
      const next = [...streams, stream];
      setStreams(next);
      setStreamId(stream.id);
      setStreamLabel('');
    } catch {
      setProblem(t('stage1Error'));
    } finally {
      setBusy(false);
    }
  }

  function makeCapture(): WorkCapture {
    const requestId = Crypto.randomUUID();
    const workEventId = Crypto.randomUUID();
    const lineId = Crypto.randomUUID();
    const paymentClaims = payments.flatMap((payment, index) => {
      const amount = paymentPaise[index];
      return amount ? [{ id: payment.id, amountPaise: amount, paymentMethod: payment.method }] : [];
    });
    const candidate = voiceDraft?.interpretation.candidate;
    return {
      envelope: {
        clientRequestId: requestId,
        sourceType: voiceDraft ? 'VOICE' : 'MANUAL',
        capturedAt: new Date().toISOString(),
        language,
        ...(voiceDraft ? {
          contentText: voiceDraft.transcript,
          parsedCandidate: {
            candidate: voiceDraft.interpretation.candidate,
            rawModelCandidate: voiceDraft.interpretation.rawModelCandidate,
            validationIssues: voiceDraft.interpretation.validationIssues,
            provider: voiceDraft.interpretation.provider,
            modelUsed: voiceDraft.interpretation.modelUsed,
            workerReviewed: voiceReviewed,
          },
          unresolvedFields: voiceDraft.interpretation.candidate.unresolvedFields,
        } : {}),
      },
      incomeStreamId: streamId,
      workEventId,
      ...(customer.trim() ? { counterparty: { displayName: customer.trim() } } : {}),
      ...(validDay(workDate) ? { workDate: validDay(workDate) } : {}),
      ...(validDay(dueDate) ? { dueDate: validDay(dueDate) } : {}),
      completionStatus,
      lineItems: [
        {
          id: lineId,
          ...(selectedService ? { serviceId: selectedService.id } : {}),
          serviceLabel: chosenService,
          ...(Number(quantity) > 0 ? { quantity: Number(quantity) } : {}),
          agreedAmountPaise: totalPaise ?? null,
          fieldOrigin: voiceDraft ? 'EXTRACTED' : 'EXPLICIT',
        },
      ],
      payments: paymentClaims.map((payment) => ({
        ...payment,
        claimKind: candidate?.intent === 'record_advance' ? 'ADVANCE' : 'RECEIPT',
        financialClass: 'WORK_INCOME',
        reportedStatus: 'REPORTED_RECEIVED',
      })),
      allocations: paymentClaims.map((payment) => ({
        id: Crypto.randomUUID(),
        paymentClaimId: payment.id,
        allocatedPaise: payment.amountPaise,
      })),
    };
  }

  async function saveClaim() {
    if (!token || !workerId || !canSave || result || busy) return;
    setBusy(true);
    setProblem('');
    setResult(null);
    const capture = makeCapture();
    try {
      await saveStage1Capture(db, workerId, capture);
      const committed = await createWorkCapture(token, capture);
      await markStage1CaptureSynced(db, workerId, capture.envelope.clientRequestId, committed);
      if (useSession.getState().session?.workerId !== workerId) return;
      setResult(committed);
      setConfirmationStatus(null);
      setConfirmationUrl('');
      setVoiceDraft(null);
      setVoiceReviewed(false);
      await refreshReceivables().catch(() => {});
      await refreshQueue();
    } catch (error) {
      const message = error instanceof ApiError ? error.code : 'OFFLINE';
      await markStage1CaptureFailed(db, workerId, capture.envelope.clientRequestId, message);
      if (useSession.getState().session?.workerId === workerId) setProblem(t('stage1Error'));
      await refreshQueue();
    } finally {
      if (useSession.getState().session?.workerId === workerId) setBusy(false);
    }
  }

  function startAnotherWork() {
    setResult(null);
    setEvidenceResult(null);
    setConfirmationUrl('');
    setVoiceDraft(null);
    setVoiceReviewed(false);
    setServiceId('');
    setServiceName('');
    setCustomer('');
    setQuantity('');
    setAgreed('');
    setPayments([{ id: Crypto.randomUUID(), method: 'CASH', amount: '' }]);
    setWorkDate('');
    setDueDate('');
    setProblem('');
  }

  function useVoiceDraft(transcript: string, interpretation: InterpretTextResponse) {
    const candidate = interpretation.candidate;
    setVoiceDraft({ transcript, interpretation });
    setVoiceReviewed(false);
    setCustomer(candidate.customerName ?? '');
    setServiceName(candidate.workDescription ?? '');
    setServiceId(candidate.serviceId ?? '');
    setQuantity(candidate.quantity === null ? '' : String(candidate.quantity));
    setAgreed(candidate.agreedAmountPaise === null ? '' : (candidate.agreedAmountPaise / 100).toFixed(2));
    if (candidate.workDate) setWorkDate(candidate.workDate);
    setPayments(candidate.payments
      .filter((payment) => payment.status === 'REPORTED_RECEIVED' && payment.direction !== 'OUT' && payment.amountPaise > 0)
      .map((payment) => ({
        id: Crypto.randomUUID(),
        method: payment.paymentMethod,
        amount: (payment.amountPaise / 100).toFixed(2),
      })));
    setCompletionStatus(candidate.completionStatus);
  }

  async function retryPending() {
    if (!token || !workerId) return;
    setBusy(true);
    for (const row of await getPendingStage1Captures(db, workerId)) {
      if (useSession.getState().session?.workerId !== workerId) break;
      try {
        const committed = await createWorkCapture(token, readStage1Capture(row));
        await markStage1CaptureSynced(db, workerId, row.client_request_id, committed);
      } catch (error) {
        await markStage1CaptureFailed(db, workerId, row.client_request_id, error instanceof ApiError ? error.code : 'OFFLINE');
      }
    }
    await refreshQueue();
    if (useSession.getState().session?.workerId === workerId) setBusy(false);
  }

  async function chooseEvidence() {
    if (!token || !result) return;
    setBusy(true);
    setProblem('');
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      const attached = await attachEvidence(
        token,
        result.workEventId,
        asset.uri,
        asset.fileName ?? 'supporting-image.jpg',
        asset.mimeType ?? null
      );
      setEvidenceResult(attached);
    } catch {
      setProblem(t('stage1Error'));
    } finally {
      setBusy(false);
    }
  }

  async function requestCustomerConfirmation(workEventId: string) {
    if (!token || !workEventId) return;
    setBusy(true);
    setProblem('');
    try {
      const link = await createConfirmationLink(token, workEventId, language);
      setConfirmationWorkId(workEventId);
      setConfirmationStatus({ status: 'AWAITING_RESPONSE', response: null, respondedAt: null });
      const url = `${siteUrl()}${link.path}`;
      setConfirmationUrl(url);
      setConfirmationExpiresAt(link.expiresAt);
      await Share.share({ message: `Please review this KANAKKU work record: ${url}`, url });
    } catch {
      setProblem(t('stage1Error'));
    } finally {
      setBusy(false);
    }
  }

  async function shareCustomerConfirmation() {
    if (!confirmationUrl) return;
    await Share.share({ message: `Please review this KANAKKU work record: ${confirmationUrl}`, url: confirmationUrl });
  }

  async function refreshCustomerConfirmation(workEventId = confirmationWorkId) {
    if (!token || !workEventId) return;
    try {
      setConfirmationStatus(await getConfirmationStatus(token, workEventId));
    } catch {
      setProblem(t('stage1Error'));
    }
  }

  async function settleExistingWork() {
    if (!token || !settleWorkId) return;
    const amount = amountPaise(settleAmount);
    const selected = receivables.find((item) => item.workEventId === settleWorkId);
    if (!amount || !selected || (selected.outstandingPaise !== null && amount > selected.outstandingPaise)) {
      setProblem('Enter a valid payment no greater than the outstanding balance.');
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      const paymentId = Crypto.randomUUID();
      await addWorkPayment(token, selected.workEventId, {
        envelope: {
          clientRequestId: Crypto.randomUUID(),
          sourceType: 'MANUAL',
          capturedAt: new Date().toISOString(),
          language,
          contentText: 'Later payment against existing work',
        },
        payment: {
          id: paymentId,
          amountPaise: amount,
          paymentMethod: settleMethod,
          claimKind: 'RECEIPT',
          financialClass: 'WORK_INCOME',
          reportedStatus: 'REPORTED_RECEIVED',
          paidAt: new Date().toISOString(),
        },
        allocatedPaise: amount,
      });
      setSettleWorkId('');
      setSettleAmount('');
      await refreshReceivables();
    } catch {
      setProblem(t('stage1Error'));
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <StackScreen>
        <ThemedText>{t('stage1NeedLogin')}</ThemedText>
        <Button title={t('loginTitle')} onPress={() => router.push('/login')} />
      </StackScreen>
    );
  }

  return (
    <StackScreen>
      <DemoDataNotice />
      {!result ? <>
      <ThemedText>{t('stage1Intro')}</ThemedText>
      {mode !== 'manual' && streamId ? <VoiceCapture token={token} language={language} incomeStreamId={streamId} onUseDraft={useVoiceDraft} /> : null}
      <Button variant="secondary" title="Record an expense or money movement" onPress={() => router.push('/stage1-other')} />
      <Button variant="quiet" title="Import past records (CSV)" onPress={() => router.push('/stage1-import')} />
      <ThemedText variant="heading">{t('stage1Occupation')}</ThemedText>
      {streams.length > 0 ? (
        <Chips
          label={t('stage1Occupation')}
          value={streamId}
          onChange={(value) => { markVoiceDraftEdited(); setStreamId(value); setServiceId(''); setServiceName(''); }}
          options={streams.map((stream) => ({ value: stream.id, label: stream.label }))}
        />
      ) : (
        <ThemedText>{t('stage1NoStreams')}</ThemedText>
      )}
      {streams.length > 0 ? <Button variant="quiet" title={showNewStream ? 'Use an existing occupation' : 'Add another occupation'} onPress={() => setShowNewStream((value) => !value)} /> : null}
      {showNewStream || streams.length === 0 ? <>
      {templates.length > 0 ? (
        <Chips
          label={t('stage1Occupation')}
          value={occupation}
          onChange={(code) => {
            setOccupation(code);
            setStreamLabel(templates.find((item) => item.code === code)?.label ?? '');
          }}
          options={templates.map((item) => ({ value: item.code, label: item.label }))}
        />
      ) : null}
      <Field label={t('stage1StreamName')} value={streamLabel} onChangeText={setStreamLabel} maxLength={80} />
      <Button title={t('stage1CreateStream')} onPress={addStream} loading={busy} disabled={!streamLabel.trim()} />
      </> : null}

      {streamId ? (
        <>
          <ThemedText variant="heading">{t('stage1Summary')}</ThemedText>
          {services.length ? (
            <Chips
              label={t('stage1Service')}
              value={serviceId}
              onChange={(id) => {
                markVoiceDraftEdited();
                setServiceId(id);
                setServiceName('');
              }}
              options={services.filter((service) => service.incomeStreamId === streamId).map((service) => ({ value: service.id, label: service.label }))}
            />
          ) : null}
          <Field label={t('stage1CustomService')} value={serviceName} onChangeText={(value) => { markVoiceDraftEdited(); setServiceName(value); }} maxLength={120} />
          <Field label={t('stage1Customer')} value={customer} onChangeText={(value) => { markVoiceDraftEdited(); setCustomer(value); }} maxLength={120} />
          <Field label="Quantity (optional)" value={quantity} onChangeText={(value) => { markVoiceDraftEdited(); setQuantity(value); }} keyboardType="decimal-pad" />
          <Field label={t('stage1Agreed')} value={agreed} onChangeText={(value) => { markVoiceDraftEdited(); setAgreed(value); }} keyboardType="decimal-pad" error={agreed.trim() && amountPaise(agreed) === undefined ? 'Enter a positive amount with up to two decimal places.' : null} />
          <ThemedText variant="bodyStrong">Reported received payments</ThemedText>
          {payments.map((payment, index) => (
            <View key={payment.id} style={styles.summary}>
              <Chips
                label={`Payment ${index + 1} method`}
                value={payment.method}
                onChange={(method) => { markVoiceDraftEdited(); setPayments((current) => current.map((row) => row.id === payment.id ? { ...row, method: method as typeof payment.method } : row)); }}
                options={[
                  { value: 'CASH', label: 'Cash' }, { value: 'UPI', label: 'UPI' },
                  { value: 'BANK', label: 'Bank' }, { value: 'PLATFORM', label: 'Platform' },
                  { value: 'OTHER', label: 'Other' }, { value: 'UNKNOWN', label: 'Unknown' },
                ]}
              />
              <Field label={`Payment ${index + 1} amount (₹)`} value={payment.amount} onChangeText={(amount) => { markVoiceDraftEdited(); setPayments((current) => current.map((row) => row.id === payment.id ? { ...row, amount } : row)); }} keyboardType="decimal-pad" error={payment.amount.trim() && amountPaise(payment.amount) === undefined ? 'Enter a positive amount with up to two decimal places.' : null} />
              <Button variant="quiet" title="Remove payment row" onPress={() => setPayments((current) => current.filter((row) => row.id !== payment.id))} disabled={payments.length <= 1} />
            </View>
          ))}
          <Button variant="secondary" title="Add another payment" onPress={() => setPayments((current) => [...current, { id: Crypto.randomUUID(), method: 'UNKNOWN', amount: '' }])} />
          <Field label={t('stage1WorkDate')} value={workDate} onChangeText={(value) => { markVoiceDraftEdited(); setWorkDate(value); }} maxLength={10} placeholder="2026-12-17" error={workDate.trim() && !validDay(workDate) ? 'Enter a valid date as YYYY-MM-DD.' : null} />
          <Field label={t('stage1DueDate')} value={dueDate} onChangeText={(value) => { markVoiceDraftEdited(); setDueDate(value); }} maxLength={10} placeholder="2026-12-24" error={dueDate.trim() && !validDay(dueDate) ? 'Enter a valid date as YYYY-MM-DD.' : null} />
          <View style={styles.summary}>
            <ThemedText variant="bodyStrong">{t('stage1Summary')}</ThemedText>
            <ThemedText>{`${t('stage1Received')}: ₹${(receivedPaise / 100).toFixed(2)}`}</ThemedText>
            {totalPaise === undefined ? (
              <ThemedText>{t('stage1UnknownAmount')}</ThemedText>
            ) : (
              <ThemedText>{`${t('stage1Outstanding')}: ₹${(Math.max(totalPaise - receivedPaise, 0) / 100).toFixed(2)}`}</ThemedText>
            )}
            {overflow ? <ThemedText role="alert">Payment is greater than the agreed work value. Review the amounts.</ThemedText> : null}
          </View>
          <ThemedText variant="small">{t('stage1NotVerified')}</ThemedText>
          {voiceDraft ? (
            <View style={styles.summary}>
              <ThemedText role="alert">Voice interpreted as a draft. Check each field and payment row against the transcript before saving.</ThemedText>
              {voiceDraft.interpretation.validationIssues.map((issue) => <ThemedText key={issue} role="alert">Needs review: {issue}</ThemedText>)}
              {voiceDraft.interpretation.candidate.conflictingFields.map((field) => <ThemedText key={field} role="alert">Conflicting field: {field}</ThemedText>)}
              <Button title={voiceReviewed ? 'Voice draft reviewed' : 'I checked and corrected this draft'} onPress={() => setVoiceReviewed(true)} disabled={voiceReviewed || busy} />
            </View>
          ) : null}
          <Button title={t('stage1SaveClaim')} onPress={saveClaim} loading={busy} disabled={!canSave} />
        </>
      ) : null}
      </> : null}

      {result ? (
        <View style={styles.summary}>
          <ThemedText variant="bodyStrong">{t('stage1Saved')}</ThemedText>
          {amountPaise(agreed) ? <ThemedText>Work value: ₹{agreed}</ThemedText> : null}
          <ThemedText>{`${t('stage1Received')}: ₹${(result.reportedReceivedPaise / 100).toFixed(2)}`}</ThemedText>
          {result.outstandingPaise !== null ? <ThemedText>{`${t('stage1Outstanding')}: ₹${(result.outstandingPaise / 100).toFixed(2)}`}</ThemedText> : null}
          <ThemedText>{t('stage1NotVerified')}</ThemedText>
          <ThemedText variant="small">Work saved. Supporting records are being checked separately.</ThemedText>
          <Button variant="secondary" title="View TrustGraph" onPress={() => router.push({ pathname: '/stage2-graph', params: { workId: result.workEventId } })} />
          <Button title="View saved transaction" onPress={() => router.push({ pathname: '/work/[id]', params: { id: result.workEventId } })} />
          <Button variant="quiet" title="Back to Home" onPress={() => router.replace('/')} />
          <Button variant="secondary" title="Record another work" onPress={startAnotherWork} />
          <Button variant="quiet" title="Open Income Inbox" onPress={() => router.push('/stage2')} />
          {evidenceResult ? (
            <ThemedText>{t('stage1EvidenceAttached')}</ThemedText>
          ) : (
            <Button variant="secondary" title={t('stage1AttachEvidence')} onPress={chooseEvidence} loading={busy} />
          )}
          <Button variant="secondary" title="Request customer acknowledgment" onPress={() => requestCustomerConfirmation(result.workEventId)} loading={busy} />
          {confirmationWorkId === result.workEventId && confirmationUrl ? (
            <View style={styles.qrCard}>
              <ThemedText variant="bodyStrong">Customer acknowledgment QR</ThemedText>
              <QRCode value={confirmationUrl} size={192} backgroundColor="#FFFFFF" color="#111827" />
              <ThemedText selectable>{confirmationUrl}</ThemedText>
              {confirmationExpiresAt ? <ThemedText variant="small">Expires {new Date(confirmationExpiresAt).toLocaleString()}</ThemedText> : null}
              <Button variant="quiet" title="Share acknowledgment link" onPress={shareCustomerConfirmation} />
              <Button variant="quiet" title="Refresh acknowledgment status" onPress={refreshCustomerConfirmation} />
            </View>
          ) : null}
          {confirmationStatus?.status === 'RESPONDED' ? <ThemedText>Customer response: {confirmationStatus.response}</ThemedText> : null}
          {confirmationStatus?.status === 'AWAITING_RESPONSE' ? <ThemedText>Awaiting customer response</ThemedText> : null}
        </View>
      ) : null}
      {problem ? <ThemedText role="alert">{problem}</ThemedText> : null}
      {queue.length ? <ThemedText variant="heading">Saved on this device</ThemedText> : null}
      {queue.map((row) => (
        <ThemedText key={row.client_request_id} variant="small">
          {row.state === 'SYNCED' ? 'Saved to the server' : row.state === 'FAILED' ? 'Could not sync yet. Retry when connected.' : 'Waiting to sync'}
        </ThemedText>
      ))}
      {queue.some((row) => row.state !== 'SYNCED') ? (
        <Button variant="secondary" title={t('stage1Sync')} onPress={retryPending} loading={busy} />
      ) : null}
      <ThemedText variant="heading">Pending payments</ThemedText>
      {receivables.length === 0 ? <ThemedText>No known outstanding work is waiting for payment.</ThemedText> : null}
      {receivables.map((item) => (
        <View key={item.workEventId} style={styles.summary}>
          <ThemedText variant="bodyStrong">{item.counterpartyName ?? 'Customer'} · {item.description}</ThemedText>
          <ThemedText>Reported received: ₹{(item.reportedReceivedPaise / 100).toFixed(2)}</ThemedText>
          <ThemedText>{item.outstandingPaise === null ? 'Agreed work amount is incomplete' : `Outstanding: ₹${(item.outstandingPaise / 100).toFixed(2)}`}</ThemedText>
          <Button variant="quiet" title="Request customer acknowledgment" onPress={() => requestCustomerConfirmation(item.workEventId)} loading={busy} />
          {confirmationWorkId === item.workEventId && confirmationUrl ? (
            <View style={styles.qrCard}>
              <ThemedText variant="bodyStrong">Customer acknowledgment QR</ThemedText>
              <QRCode value={confirmationUrl} size={192} backgroundColor="#FFFFFF" color="#111827" />
              <ThemedText selectable>{confirmationUrl}</ThemedText>
              {confirmationExpiresAt ? <ThemedText variant="small">Expires {new Date(confirmationExpiresAt).toLocaleString()}</ThemedText> : null}
              <Button variant="quiet" title="Share acknowledgment link" onPress={shareCustomerConfirmation} />
            </View>
          ) : null}
          {confirmationWorkId === item.workEventId && confirmationStatus?.status === 'RESPONDED' ? <ThemedText>Customer response: {confirmationStatus.response}</ThemedText> : null}
          {confirmationWorkId === item.workEventId && confirmationUrl ? <Button variant="quiet" title="Refresh acknowledgment status" onPress={() => refreshCustomerConfirmation(item.workEventId)} /> : null}
          {settleWorkId === item.workEventId ? (
            <>
              <Field label="Payment received (₹)" value={settleAmount} onChangeText={setSettleAmount} keyboardType="decimal-pad" />
              <Chips label="Payment method" value={settleMethod} onChange={setSettleMethod} options={[{ value: 'CASH', label: 'Cash' }, { value: 'UPI', label: 'UPI' }]} />
              <Button title="Save payment against this work" onPress={settleExistingWork} loading={busy} disabled={!amountPaise(settleAmount)} />
            </>
          ) : (
            <Button variant="secondary" title="Record later payment" onPress={() => setSettleWorkId(item.workEventId)} />
          )}
          <ThemedText variant="small">Your reported payment · supporting records checked separately</ThemedText>
        </View>
      ))}
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  summary: { gap: spacing.xs, padding: spacing.md, borderRadius: 16, backgroundColor: colors.paper },
  qrCard: { alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: 12, backgroundColor: colors.paper },
}));
