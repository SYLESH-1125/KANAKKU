import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { View } from 'react-native';

import { getStage2Inbox, respondToInboxAction, type InboxAction, type InboxChoice } from '@/api/stage2';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { makeStyles, spacing } from '@/theme';
import { WhatsAppDraftsSection } from '../whatsapp-drafts-section';
import { inboxTitle, visibleInboxActions } from './inbox-presentation';

const options: { choice: InboxChoice; label: string }[] = [
  { choice: 'ADD_EVIDENCE', label: 'I will add evidence' },
  { choice: 'PROPOSE_CORRECTION', label: 'I need to correct this' },
  { choice: 'REQUEST_HELP', label: 'I need help' },
];

export function Stage2Inbox() {
  const token = useSession((state) => state.session)?.token;
  return <WorkerStage2Inbox key={token ?? 'signed-out'} />;
}

function WorkerStage2Inbox() {
  const styles = useStyles();
  const token = useSession((state) => state.session)?.token;
  const tokenRef = useRef(token);
  useEffect(() => { tokenRef.current = token; }, [token]);
  const [actions, setActions] = useState<InboxAction[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const [openAction, setOpenAction] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const rows = await getStage2Inbox(token);
      if (tokenRef.current !== token) return;
      setActions(rows);
      setProblem('');
    } catch {
      if (tokenRef.current === token) setProblem('Could not load actions. Your saved financial records are unchanged. Try again when connected.');
    }
  }, [token]);

  useFocusEffect(useCallback(() => {
    setActions(null);
    setProblem('');
    if (!token) return;
    let active = true;
    void getStage2Inbox(token).then((rows) => {
      if (active && tokenRef.current === token) setActions(rows);
    }).catch(() => {
      if (active && tokenRef.current === token) {
        setProblem('Could not load actions. Your saved financial records are unchanged. Try again when connected.');
      }
    });
    return () => { active = false; };
  }, [token]));

  const respond = async (action: InboxAction, choice: InboxChoice) => {
    if (!token) return;
    setBusy(action.id);
    try {
      await respondToInboxAction(token, action, choice);
      if (tokenRef.current === token) await refresh();
    } catch {
      if (tokenRef.current === token) setProblem('Your response was not confirmed. Refresh before retrying.');
    } finally {
      if (tokenRef.current === token) setBusy(null);
    }
  };

  const visible = actions ? visibleInboxActions(actions) : null;

  return (
    <StackScreen>
      <View style={styles.content}>
        <ThemedText variant="title" role="heading">Inbox</ThemedText>
        <ThemedText>
          Check payments and supporting records that need your attention. Your original entries remain in your history.
        </ThemedText>
        <Button variant="secondary" title="View my TrustGraph" onPress={() => router.push('/stage2-graph')} />
        <WhatsAppDraftsSection all />
        {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
        {!token ? <ThemedText>Sign in to view your actions.</ThemedText> : null}
        {token && actions === null && !problem ? <ThemedText>Loading actions…</ThemedText> : null}
        {visible?.length === 0 ? <ThemedText>No actions need attention. Optional supporting records can be added from a transaction.</ThemedText> : null}
        {visible?.map((action) => (
          <Card key={action.id} tone={action.reason_code.includes('MISMATCH') || action.reason_code.includes('DISPUTE') ? 'yellow' : 'plain'}>
            <ThemedText variant="bodyStrong" role="heading">{inboxTitle(action)}</ThemedText>
            <ThemedText>{action.explanation}</ThemedText>
            <Button variant="secondary" title={openAction === action.id ? 'Hide options' : 'Review'}
              onPress={() => setOpenAction(openAction === action.id ? null : action.id)} />
            {openAction === action.id ? <>
            {action.work_event_id ? <Button variant="secondary" title="Inspect affected transaction" onPress={() => router.push({ pathname: '/work/[id]', params: { id: action.work_event_id! } })} /> : null}
            {action.work_event_id ? <Button variant="quiet" title="See supporting relationships" onPress={() => router.push({ pathname: '/stage2-graph', params: { workId: action.work_event_id! } })} /> : null}
            {action.work_event_id && (action.related_type === 'PAYMENT_CLAIM' || action.related_type === 'WORK_EVENT') ?
              <Button variant="quiet" title="Attach supporting receipt" onPress={() => router.push({ pathname: '/stage2-evidence', params: {
                workId: action.work_event_id!, claimId: action.related_type === 'PAYMENT_CLAIM' ? action.related_id : '',
                claimVersion: String(action.related_type === 'PAYMENT_CLAIM' ? action.target_claim_version ?? 0 : action.related_version),
              } })} /> : null}
            <View style={styles.options}>
              {options.map(({ choice, label }) => (
                <Button
                  key={choice}
                  title={label}
                  variant="quiet"
                  loading={busy === action.id}
                  disabled={busy !== null}
                  onPress={() => void respond(action, choice)}
                />
              ))}
            </View>
            </> : null}
          </Card>
        ))}
        <Button variant="secondary" title="Refresh" onPress={() => void refresh()} />
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles(() => ({ content: { gap: spacing.md }, options: { gap: spacing.xs } }));
