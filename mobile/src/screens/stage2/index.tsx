import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { View } from 'react-native';

import { getStage2Inbox, respondToInboxAction, type InboxAction, type InboxChoice } from '@/api/stage2';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { makeStyles, spacing } from '@/theme';

const options: { choice: InboxChoice; label: string }[] = [
  { choice: 'KEEP_DECLARATION', label: 'Keep my recorded statement' },
  { choice: 'ADD_EVIDENCE', label: 'I will add evidence' },
  { choice: 'PROPOSE_CORRECTION', label: 'I need to correct this' },
  { choice: 'REQUEST_HELP', label: 'I need help' },
];

export function Stage2Inbox() {
  const styles = useStyles();
  const token = useSession((state) => state.session)?.token;
  const [actions, setActions] = useState<InboxAction[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState('');

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      setActions(await getStage2Inbox(token));
      setProblem('');
    } catch {
      setProblem('Could not load actions. Your saved financial records are unchanged. Try again when connected.');
      setActions([]);
    }
  }, [token]);

  useFocusEffect(useCallback(() => {
    setActions(null);
    setProblem('');
    if (!token) return;
    let active = true;
    void getStage2Inbox(token).then((rows) => {
      if (active) setActions(rows);
    }).catch(() => {
      if (active) {
        setProblem('Could not load actions. Your saved financial records are unchanged. Try again when connected.');
        setActions([]);
      }
    });
    return () => { active = false; };
  }, [token]));

  const respond = async (action: InboxAction, choice: InboxChoice) => {
    if (!token) return;
    setBusy(action.id);
    try {
      await respondToInboxAction(token, action, choice);
      await refresh();
    } catch {
      setProblem('Your response was not confirmed. Refresh before retrying.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <StackScreen>
      <View style={styles.content}>
        <ThemedText variant="title" role="heading">Income Inbox</ThemedText>
        <ThemedText>
          These actions explain what information may help. Stage 1 claims stay recorded as your statements; evidence review is not a loan decision.
        </ThemedText>
        <Button variant="secondary" title="View my TrustGraph" onPress={() => router.push('/stage2-graph')} />
        {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
        {!token ? <ThemedText>Sign in to view your actions.</ThemedText> : null}
        {token && actions === null ? <ThemedText>Loading actions…</ThemedText> : null}
        {actions?.length === 0 ? <ThemedText>No actions need attention.</ThemedText> : null}
        {actions?.map((action) => (
          <Card key={action.id} tone={action.reason_code.includes('MISMATCH') || action.reason_code.includes('DISPUTE') ? 'yellow' : 'plain'}>
            <ThemedText variant="bodyStrong" role="heading">{action.reason_code.replaceAll('_', ' ')}</ThemedText>
            <ThemedText>{action.explanation}</ThemedText>
            <ThemedText variant="small">
              {action.related_type.replaceAll('_', ' ')} · version {action.related_version} · {action.source_stage}
            </ThemedText>
            {action.work_event_id ? <Button variant="secondary" title="Inspect affected transaction" onPress={() => router.push({ pathname: '/work/[id]', params: { id: action.work_event_id! } })} /> : null}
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
                  variant={choice === 'KEEP_DECLARATION' ? 'secondary' : 'quiet'}
                  loading={busy === action.id}
                  disabled={busy !== null}
                  onPress={() => void respond(action, choice)}
                />
              ))}
            </View>
          </Card>
        ))}
        <Button variant="secondary" title="Refresh" onPress={() => void refresh()} />
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles(() => ({ content: { gap: spacing.md }, options: { gap: spacing.xs } }));
