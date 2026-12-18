import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';

import { useSession } from '@/account/session';
import { getWhatsAppDrafts, type WhatsAppDraft } from '@/api/whatsapp-drafts';
import { ApiError } from '@/api/client';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';
import { formatMoney } from '@/utils/money';

const categoryName = (value: string | null) => ({
  WORK_INCOME: 'Work income', BUSINESS_EXPENSE: 'Business expense',
  HOUSEHOLD_EXPENSE: 'Personal expense', PERSONAL_TRANSFER: 'Transfer or deposit',
  LOAN_RECEIVED: 'Borrowed money', LOAN_REPAYMENT: 'Loan repayment',
  OTHER_INCOME: 'Other income', REIMBURSEMENT: 'Reimbursement',
}[value || ''] || 'Needs classification');

function receivedWhen(value: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(value)) / 60000));
  if (!Number.isFinite(minutes)) return 'time unknown';
  if (minutes < 2) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} hr ago`;
  return `${Math.floor(minutes / 1440)} days ago`;
}

export function WhatsAppDraftsSection({ all = false }: { all?: boolean }) {
  const token = useSession((state) => state.session?.token);
  const [drafts, setDrafts] = useState<WhatsAppDraft[]>([]);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const live = useRef(false);
  const loadingToken = useRef<string | null>(null);
  const unavailableToken = useRef<string | null>(null);

  const refresh = useCallback(async (manual = false) => {
    if (!token || loadingToken.current === token || (!manual && unavailableToken.current === token)) return;
    loadingToken.current = token;
    try {
      const next = await getWhatsAppDrafts(token);
      if (live.current && useSession.getState().session?.token === token) {
        setDrafts(next);
        setError('');
        setLoaded(true);
        unavailableToken.current = null;
      }
    } catch (failure) {
      if (live.current && useSession.getState().session?.token === token) {
        if (failure instanceof ApiError && [401, 403, 404].includes(failure.status)) unavailableToken.current = token;
        setError(failure instanceof ApiError && failure.status === 404
          ? 'This server cannot load WhatsApp drafts yet. Update and restart the backend, then refresh.'
          : 'Could not load WhatsApp drafts. Check the connection and refresh.');
      }
    } finally { if (loadingToken.current === token) loadingToken.current = null; }
  }, [token]);

  useFocusEffect(useCallback(() => {
    live.current = true;
    setDrafts([]);
    setLoaded(false);
    if (unavailableToken.current !== token) setError('');
    void refresh();
    const poll = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 8000);
    const foreground = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh();
    });
    return () => { live.current = false; clearInterval(poll); foreground.remove(); };
  }, [refresh, token]));

  const pending = drafts.filter((draft) => draft.status === 'OPEN');
  const saved = drafts.filter((draft) => draft.status === 'SAVED').slice(0, 3);
  if (!token || (!all && drafts.length === 0 && !error)) return null;
  return <Card>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flex: 1 }}>
        <Icon name="message" size={26} />
        <ThemedText variant="heading">Drafts awaiting review{loaded ? ` · ${pending.length}` : ''}</ThemedText>
      </View>
      {!all && drafts.length > 3 ? <Button variant="quiet" title="View all" onPress={() => router.push('/whatsapp-drafts/index')} /> : null}
    </View>
    {error ? <ThemedText accessibilityRole="alert">{error}</ThemedText> : null}
    {!loaded && !error ? <ThemedText>Checking WhatsApp drafts…</ThemedText> : null}
    {loaded && !error && pending.length === 0 ? <><ThemedText>No WhatsApp drafts are waiting. Entries already confirmed in WhatsApp appear in History.</ThemedText>
      <Button variant="quiet" title="Open History" onPress={() => router.push('/history')} /></> : null}
    {(all ? pending : pending.slice(0, 3)).map((draft) => <Pressable key={draft.id}
      accessibilityRole="button" accessibilityLabel={`Review WhatsApp draft, ${draft.customerName || draft.description || 'details needed'}`}
      onPress={() => router.push({ pathname: '/whatsapp-drafts/[id]', params: { id: draft.id } })}
      style={{ minHeight: 56, paddingVertical: spacing.xs, flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
      <View style={{ flex: 1 }}>
        <ThemedText variant="bodyStrong" numberOfLines={1}>{draft.customerName || draft.description || 'Details needed'}</ThemedText>
        <ThemedText variant="small" numberOfLines={1}>WhatsApp · {draft.description || categoryName(draft.category)}</ThemedText>
        <ThemedText variant="small">{categoryName(draft.category)} · {receivedWhen(draft.receivedAt)}</ThemedText>
        {draft.missingFields.length ? <ThemedText variant="small">Needs: {draft.missingFields[0]}</ThemedText> : null}
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <ThemedText variant="bodyStrong">{draft.amountPaise == null ? 'Amount needed' : formatMoney(draft.amountPaise)}</ThemedText>
        <ThemedText variant="small">{draft.paymentMethod || 'Method needed'}</ThemedText>
      </View>
    </Pressable>)}
    {saved.length > 0 ? <ThemedText variant="bodyStrong">Recently saved from WhatsApp</ThemedText> : null}
    {saved.map((entry) => <Pressable key={entry.id} accessibilityRole="button"
      accessibilityLabel={`View saved WhatsApp entry, ${entry.customerName || entry.description || 'financial record'}`}
      onPress={() => entry.workEventId ? router.push({ pathname: '/work/[id]', params: { id: entry.workEventId } }) : router.push('/history')}
      style={{ minHeight: 48, paddingVertical: spacing.xs }}>
      <ThemedText variant="bodyStrong">{entry.customerName || entry.description || 'Financial entry'}</ThemedText>
      <ThemedText variant="small">Saved · {entry.amountPaise == null ? 'View record' : formatMoney(entry.amountPaise)} · View transaction</ThemedText>
    </Pressable>)}
    {all || error ? <Button variant="quiet" title="Refresh drafts" onPress={() => void refresh(true)} /> : null}
  </Card>;
}
