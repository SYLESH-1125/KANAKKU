import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { siteUrl } from '@/api/base-url';
import { ApiError } from '@/api/client';
import {
  createConfirmationLink, createPaymentConfirmationLink, getConfirmationStatus,
  getPaymentConfirmationStatus, type ConfirmationStatus,
} from '@/api/stage1';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';
import { formatMoney } from '@/utils/money';

type Props = {
  token: string;
  workId: string;
  payment?: { id: string; allocated_paise: number; method: string };
  language: 'en' | 'ta' | 'hi';
  onResponse: () => void;
  readOnly?: boolean;
};

/** A link's plaintext token exists only on the device that created it. Reloading shows status,
 * and replacement is an explicit choice because the previous QR will stop working. */
export function CustomerAcknowledgment({ token, workId, payment, language, onResponse, readOnly = false }: Props) {
  const router = useRouter();
  const [status, setStatus] = useState<ConfirmationStatus | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const liveRef = useRef(false);
  const statusRef = useRef<ConfirmationStatus | null>(null);
  const lastResponseRef = useRef<string | null>(null);
  const paymentId = payment?.id;

  const refresh = useCallback(async () => {
    const next = paymentId
      ? await getPaymentConfirmationStatus(token, workId, paymentId)
      : await getConfirmationStatus(token, workId);
    if (!liveRef.current || useSession.getState().session?.token !== token) return;
    if (statusRef.current?.status === 'RESPONDED' && next.status !== 'RESPONDED') return;
    statusRef.current = next;
    setStatus(next);
    if (next.status === 'RESPONDED') {
      setLink(null);
      const key = `${next.response}:${next.respondedAt}`;
      if (lastResponseRef.current !== key) {
        lastResponseRef.current = key;
        onResponse();
      }
    } else if (next.status === 'EXPIRED') setLink(null);
  }, [token, workId, paymentId, onResponse]);

  useFocusEffect(useCallback(() => {
    liveRef.current = true;
    void refresh().catch(() => setError('Could not refresh customer status.'));
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' && statusRef.current?.status === 'AWAITING_RESPONSE') {
        void refresh().catch(() => setError('Could not refresh customer status.'));
      }
    }, 2500);
    const foreground = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh().catch(() => setError('Could not refresh customer status.'));
    });
    return () => { liveRef.current = false; clearInterval(timer); foreground.remove(); };
  }, [refresh]));

  async function generate(replacePending = false) {
    if (busyRef.current || !liveRef.current || (statusRef.current?.status === 'AWAITING_RESPONSE' && !replacePending)) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const result = paymentId
        ? await createPaymentConfirmationLink(token, workId, paymentId, language, replacePending)
        : await createConfirmationLink(token, workId, language, replacePending);
      if (!liveRef.current || useSession.getState().session?.token !== token) return;
      setLink(`${siteUrl()}${result.path}`);
      const next: ConfirmationStatus = { status: 'AWAITING_RESPONSE', response: null,
        respondedAt: null, expiresAt: result.expiresAt };
      statusRef.current = next;
      setStatus(next);
    } catch (cause) {
      if (!liveRef.current) return;
      if (cause instanceof ApiError && cause.code === 'CONFIRMATION_PENDING') {
        await refresh().catch(() => {});
        setError('A request is already waiting. Replace it only if you need a new QR.');
      } else setError('Could not create the customer request. Try again.');
    } finally { busyRef.current = false; if (liveRef.current) setBusy(false); }
  }

  const answered = status?.status === 'RESPONDED';
  const pending = status?.status === 'AWAITING_RESPONSE';
  if (readOnly && !answered && !pending) return null;
  return <View style={{ gap: spacing.xs, paddingVertical: spacing.xs }}>
    {payment ? <ThemedText variant="bodyStrong">{formatMoney(payment.allocated_paise)} · {payment.method}</ThemedText> : null}
    {error ? <ThemedText accessibilityRole="alert">{error}</ThemedText> : null}
    {answered ? <>
      <ThemedText variant="bodyStrong">{status.response === 'CONFIRMED' ? 'Customer confirmed' : 'Customer raised a discrepancy'}</ThemedText>
      {status.respondedAt ? <ThemedText variant="small">Responded {new Date(status.respondedAt).toLocaleString()}</ThemedText> : null}
      <Button variant="quiet" title={status.response === 'CONFIRMED' ? 'View in TrustGraph' : 'Review in Inbox'}
        onPress={() => status.response === 'CONFIRMED'
          ? router.push({ pathname: '/stage2-graph', params: { workId } }) : router.push('/inbox')} />
    </> : pending ? <>
      <ThemedText variant="bodyStrong">Waiting for customer response</ThemedText>
      {status.expiresAt ? <ThemedText variant="small">Expires {new Date(status.expiresAt).toLocaleString()}</ThemedText> : null}
      {link ? <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <QRCode value={link} size={180} />
        <Button variant="quiet" title="Share link" onPress={() => void Share.share({ message: link })} />
      </View> : <ThemedText variant="small">This request is still active. Its link is available on the device where it was created.</ThemedText>}
      {!readOnly ? <Button variant="quiet" title="Replace request with a new QR" loading={busy}
        onPress={() => void generate(true)} /> : null}
    </> : <>
      {status?.status === 'EXPIRED' ? <ThemedText>Request expired.</ThemedText> : null}
      {!readOnly ? <Button variant="secondary" title={busy ? 'Creating QR...' : payment ? 'Request confirmation for this payment' : 'Request confirmation for this work'}
        loading={busy} onPress={() => void generate()} /> : null}
    </>}
  </View>;
}
