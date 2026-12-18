import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Pressable, View } from 'react-native';

import { getStage2Inbox, type InboxAction } from '@/api/stage2';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { makeStyles, spacing } from '@/theme';
import { WhatsAppDraftsSection } from '../whatsapp-drafts-section';
import { groupInboxActions, inboxTitle } from './inbox-presentation';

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

  const visible = actions ? groupInboxActions(actions) : null;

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
        {visible && visible.length > 0 ? <View style={styles.list}>
          <ThemedText variant="heading">Needs attention · {visible.length}</ThemedText>
          {visible.map((group) => <View key={group.id} style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Review ${inboxTitle(group.items[0])}`}
              accessibilityState={{ expanded: openAction === group.id }}
              onPress={() => setOpenAction(openAction === group.id ? null : group.id)} style={styles.summary}>
              <View style={{ flex: 1 }}>
                <ThemedText variant="bodyStrong">{inboxTitle(group.items[0])}</ThemedText>
                <ThemedText variant="small" numberOfLines={1}>{group.issueCount > 1 ? `${group.issueCount} details on this transaction` : group.items[0].explanation}</ThemedText>
              </View>
              <ThemedText>{openAction === group.id ? '−' : '+'}</ThemedText>
            </Pressable>
            {openAction === group.id ? <View style={styles.options}>
              {group.items[0].work_event_id ? <>
                <Button title="Inspect affected transaction" onPress={() => router.push({ pathname: '/work/[id]', params: { id: group.items[0].work_event_id! } })} />
                <Button variant="quiet" title="View in TrustGraph" onPress={() => router.push({ pathname: '/stage2-graph', params: { workId: group.items[0].work_event_id! } })} />
              </> : null}
              {group.items.map((action, index) => <View key={action.id} style={styles.options}>
                {group.items.length > 1 ? <ThemedText variant="bodyStrong">{inboxTitle(action)}</ThemedText> : null}
                <ThemedText>{action.explanation}</ThemedText>
                {action.status === 'IN_PROGRESS' ? <ThemedText variant="small">Response recorded · still needs review</ThemedText> : null}
                {!group.items.slice(0, index).some((previous) => previous.related_id === action.related_id && previous.related_type === action.related_type) && action.work_event_id && (action.related_type === 'PAYMENT_CLAIM' || action.related_type === 'WORK_EVENT') ?
                  <Button variant="quiet" title="Attach supporting receipt" onPress={() => router.push({ pathname: '/stage2-evidence', params: {
                    workId: action.work_event_id!, claimId: action.related_type === 'PAYMENT_CLAIM' ? action.related_id : '',
                    claimVersion: String(action.related_type === 'PAYMENT_CLAIM' ? action.target_claim_version ?? 0 : action.related_version),
                  } })} /> : null}
              </View>)}
            </View> : null}
          </View>)}
        </View> : null}
        <Button variant="secondary" title="Refresh" onPress={() => void refresh()} />
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({ content: { gap: spacing.md }, options: { gap: spacing.xs, paddingBottom: spacing.sm }, list: { gap: spacing.xs }, row: { borderBottomWidth: 1, borderBottomColor: colors.surface }, summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 64, paddingVertical: spacing.sm } }));


