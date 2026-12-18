import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Pressable, Share, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { siteUrl } from '@/api/base-url';
import { createPaymentConfirmationLink } from '@/api/stage1';
import { getHouseholdTrustGraph, getTrustGraph, getTrustGraphWork, getWorkerTrustGraph, rejectPaymentMatch, type GraphWork, type TrustGraph, type TrustGraphNode } from '@/api/stage2';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { makeStyles, spacing, useColors } from '@/theme';

import { TrustGraphCanvas } from './trust-graph-canvas';

const money = (paise: number | null | undefined) => paise == null ? 'Unknown' : `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const readableDetail = (value: string) => value.replace(/(\d+) paise/g, (_, amount: string) => money(Number(amount)));

export function TrustGraphScreen() {
  const token = useSession((state) => state.session)?.token;
  const { workId } = useLocalSearchParams<{ workId?: string }>();
  return <WorkerTrustGraphScreen key={`${token ?? 'signed-out'}:${workId ?? ''}`} />;
}

function WorkerTrustGraphScreen() {
  const { workId: requestedWorkId } = useLocalSearchParams<{ workId?: string }>();
  const styles = useStyles();
  const colors = useColors();
  const token = useSession((state) => state.session)?.token;
  const tokenRef = useRef(token);
  const requestVersion = useRef(0);
  const focusChoice = useRef({ workId: '', scope: 'transaction' as 'transaction' | 'worker' | 'household' });
  const [works, setWorks] = useState<GraphWork[]>([]);
  const [workId, setWorkId] = useState('');
  const [scope, setScope] = useState<'transaction' | 'worker' | 'household'>('transaction');
  const [graph, setGraph] = useState<TrustGraph | null>(null);
  const [selected, setSelected] = useState<TrustGraphNode | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [search, setSearch] = useState('');
  const [occupationFilter, setOccupationFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'settled' | 'unknown'>('all');
  const [matchReason, setMatchReason] = useState('');
  const [paymentLink, setPaymentLink] = useState<{ paymentId: string; url: string } | null>(null);
  const [showWorkPicker, setShowWorkPicker] = useState(false);

  useEffect(() => {
    tokenRef.current = token;
    queueMicrotask(() => {
      if (tokenRef.current !== token) return;
      setWorks([]);
      setGraph(null);
      setSelected(null);
      setPaymentLink(null);
      setProblem('');
      setWorkId('');
      setScope('transaction');
      setBusy(false);
    });
  }, [token]);

  const loadGraph = useCallback(async (id: string) => {
    if (!token || !id) return;
    const version = ++requestVersion.current;
    focusChoice.current = { workId: id, scope: 'transaction' };
    setBusy(true);
    setGraph(null);
    setSelected(null);
    setPaymentLink(null);
    try {
      const result = await getTrustGraph(token, id);
      if (tokenRef.current !== token || version !== requestVersion.current) return;
      setGraph(result);
      setSelected(result.nodes[0] ?? null);
      setPaymentLink(null);
      setProblem('');
    } catch {
      if (tokenRef.current !== token || version !== requestVersion.current) return;
      setProblem('Could not load this saved relationship graph. Refresh when connected.');
      setGraph(null);
    } finally {
      if (tokenRef.current === token && version === requestVersion.current) setBusy(false);
    }
  }, [token]);

  const changeScope = useCallback(async (next: 'transaction' | 'worker' | 'household') => {
    if (!token) return;
    setScope(next);
    focusChoice.current.scope = next;
    setGraph(null);
    setSelected(null);
    if (next === 'transaction') {
      if (workId) await loadGraph(workId);
      return;
    }
    setBusy(true);
    const version = ++requestVersion.current;
    try {
      const result = next === 'worker' ? await getWorkerTrustGraph(token) : await getHouseholdTrustGraph(token);
      if (tokenRef.current !== token || version !== requestVersion.current) return;
      setGraph(result);
      setSelected(result.nodes[0] ?? null);
      setProblem('');
    } catch {
      if (tokenRef.current !== token || version !== requestVersion.current) return;
      setGraph(null);
      setProblem(next === 'household' ? 'No saved household assessment is available.' : 'Could not load worker relationships.');
    } finally { if (tokenRef.current === token && version === requestVersion.current) setBusy(false); }
  }, [loadGraph, token, workId]);

  const refresh = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      const rows = await getTrustGraphWork(token);
      if (tokenRef.current !== token) return;
      setWorks(rows);
      setProblem('');
      const chosen = workId || requestedWorkId || rows[0]?.work_event_id || '';
      setWorkId(chosen);
      if (scope === 'transaction' && chosen) await loadGraph(chosen);
      else if (scope === 'worker' || scope === 'household') await changeScope(scope);
      else setGraph(null);
    } catch {
      if (tokenRef.current !== token) return;
      setProblem('Could not load saved work assessments. Your financial records are unchanged.');
    } finally {
      if (tokenRef.current === token) setBusy(false);
    }
  }, [changeScope, loadGraph, scope, token, workId, requestedWorkId]);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    let active = true;
    const version = ++requestVersion.current;
    const nextScope = focusChoice.current.scope;
    setBusy(true);
    setGraph(null);
    setSelected(null);
    void getTrustGraphWork(token).then(async (rows) => {
      if (!active || tokenRef.current !== token || version !== requestVersion.current) return;
      setWorks(rows);
      const firstId = requestedWorkId || focusChoice.current.workId || rows[0]?.work_event_id || '';
      setWorkId(firstId);
      focusChoice.current.workId = firstId;
      if (firstId || nextScope !== 'transaction') {
        const result = nextScope === 'worker' ? await getWorkerTrustGraph(token)
          : nextScope === 'household' ? await getHouseholdTrustGraph(token)
          : await getTrustGraph(token, firstId);
        if (active && tokenRef.current === token && version === requestVersion.current) {
          setGraph(result);
          setSelected(result.nodes[0] ?? null);
        }
      }
    }).catch(() => {
      if (active && tokenRef.current === token && version === requestVersion.current) setProblem('This selected graph is unavailable or awaiting assessment. Your financial records are unchanged.');
    }).finally(() => { if (active && version === requestVersion.current) setBusy(false); });
    return () => { active = false; };
  }, [requestedWorkId, token]));

  const selectedEdges = graph?.edges.filter((edge) => edge.from_id === selected?.id || edge.to_id === selected?.id) ?? [];
  const matchedIdentity = selected?.type === 'SOURCE_OBSERVATION' && selected.label.startsWith('CSV')
    ? selectedEdges.find((edge) => edge.from_id === selected.id && edge.relationship === 'REPRESENTS')?.to_id : undefined;
  const disputeMatch = async () => {
    if (!token || !selected || !matchedIdentity || matchReason.trim().length < 5) return;
    setBusy(true);
    try {
      await rejectPaymentMatch(token, matchedIdentity, selected.id, matchReason.trim());
      setMatchReason('');
      if (scope === 'transaction') await loadGraph(workId);
      else await changeScope(scope);
    } catch {
      setProblem('The match decision was not confirmed. Refresh and try again.');
    } finally { setBusy(false); }
  };
  const requestPaymentResponse = async () => {
    if (!token || !selected || selected.type !== 'PAYMENT_CLAIM' || !workId) return;
    setBusy(true);
    try {
      const link = await createPaymentConfirmationLink(token, workId, selected.id, 'en');
      const url = `${siteUrl()}${link.path}`;
      setPaymentLink({ paymentId: selected.id, url });
      setProblem('');
    } catch {
      setProblem('Could not create a payment-scoped customer link. Refresh this transaction and try again.');
    } finally { setBusy(false); }
  };
  const filteredWorks = works.filter((work) => {
    if (search && !`${work.occupation} ${work.work_date} ${work.work_event_id}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (occupationFilter && !(work.occupation ?? '').toLowerCase().includes(occupationFilter.toLowerCase())) return false;
    if (dateFilter && !(work.work_date ?? '').startsWith(dateFilter)) return false;
    if (statusFilter === 'pending' && !(work.outstanding_paise !== null && work.outstanding_paise > 0)) return false;
    if (statusFilter === 'settled' && work.outstanding_paise !== 0) return false;
    if (statusFilter === 'unknown' && work.outstanding_paise !== null) return false;
    return true;
  });
  const currentWork = works.find((work) => work.work_event_id === workId);

  return (
    <StackScreen>
      <View style={styles.content}>
        <ThemedText variant="title" role="heading">TrustGraph</ThemedText>
        <ThemedText>See how your work, payments and supporting records connect. This review does not certify income.</ThemedText>
        {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
        {!token ? <ThemedText>Sign in to view your saved records.</ThemedText> : null}
        {token && !busy && works.length === 0 ? <ThemedText>No assessed work records are available yet.</ThemedText> : null}
        <View style={styles.scopes}>
          <Button variant="secondary" title="Transaction" onPress={() => void changeScope('transaction')} />
          <Button variant="secondary" title="My income" onPress={() => void changeScope('worker')} />
          <Button variant="secondary" title="Household" onPress={() => void changeScope('household')} />
        </View>
        {scope === 'transaction' && currentWork ? <Pressable accessibilityRole="button" accessibilityLabel="Choose transaction"
          onPress={() => setShowWorkPicker((value) => !value)} style={styles.workChoice}>
          <ThemedText variant="bodyStrong">{currentWork.occupation ?? 'Work'} · {money(currentWork.reported_received_paise)} received</ThemedText>
          <ThemedText variant="small">{money(currentWork.outstanding_paise)} still due · {currentWork.work_date ?? 'date unknown'} · {showWorkPicker ? 'Hide work list' : 'Choose another work record'}</ThemedText>
        </Pressable> : null}
        {scope === 'transaction' && showWorkPicker ? <View style={styles.works}>
          <TextInput accessibilityLabel="Search financial history" placeholder="Search work or occupation" value={search} onChangeText={setSearch} style={styles.filter} />
          <View style={styles.scopes}>
            <TextInput accessibilityLabel="Filter occupation" placeholder="Occupation" value={occupationFilter} onChangeText={setOccupationFilter} style={styles.filterShort} />
            <TextInput accessibilityLabel="Filter date" placeholder="Date YYYY-MM-DD" value={dateFilter} onChangeText={setDateFilter} style={styles.filterShort} />
          </View>
          <View style={styles.scopes}>
            {(['all', 'pending', 'settled', 'unknown'] as const).map((value) =>
              <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: statusFilter === value }}
                onPress={() => setStatusFilter(value)} style={[styles.statusChoice, statusFilter === value && { borderColor: colors.brand, backgroundColor: colors.lime }]}>
                <ThemedText variant="small">{value}</ThemedText>
              </Pressable>)}
          </View>
          {filteredWorks.map((work) => (
            <Pressable
              key={work.work_event_id}
              accessibilityRole="button"
              accessibilityState={{ selected: work.work_event_id === workId }}
              onPress={() => { setWorkId(work.work_event_id); setShowWorkPicker(false); void loadGraph(work.work_event_id); }}
              style={[styles.workChoice, work.work_event_id === workId && { borderColor: colors.brand, backgroundColor: colors.lime }]}
            >
              <ThemedText variant="bodyStrong">{work.occupation ?? 'Work'} · {money(work.reported_received_paise)} received</ThemedText>
              <ThemedText variant="small">Work {money(work.work_value_paise)} · pending {money(work.outstanding_paise)} · {work.work_date ?? 'date unknown'} · v{work.aggregate_version}</ThemedText>
            </Pressable>
          ))}
        </View> : null}
        {busy && !graph ? <ThemedText>Loading saved relationships…</ThemedText> : null}
        {graph ? (
          <>
            <Card tone="plain">
              <ThemedText variant="small">{graph.nodes.length} records · {graph.edges.length} relationships · {graph.assessment_status.replaceAll('_', ' ')}</ThemedText>
              <TrustGraphCanvas key={`${scope}:${graph.work_event_id}`} graph={graph} selected={selected} onSelect={setSelected} />
            </Card>
            <View style={styles.keyRecords} accessibilityLabel="Important financial records in this graph">
              <ThemedText variant="bodyStrong">Payments and supporting records</ThemedText>
              {graph.nodes.filter((node) => ['PAYMENT_CLAIM', 'PAYMENT_IDENTITY', 'EVIDENCE_OBSERVATION', 'SOURCE_OBSERVATION', 'CUSTOMER_ASSERTION', 'INTEGRITY_FINDING'].includes(node.type)).slice(0, 8).map((node) => (
                <Pressable key={node.id} accessibilityRole="button" accessibilityLabel={`Inspect ${node.type.replaceAll('_', ' ')}: ${node.label}`}
                  onPress={() => setSelected(node)} style={[styles.workChoice, selected?.id === node.id && { borderColor: colors.brand }]}>
                  <ThemedText variant="bodyStrong">{readableDetail(node.label)}</ThemedText>
                  {node.status ? <ThemedText variant="small">{node.status.replaceAll('_', ' ')}</ThemedText> : null}
                </Pressable>
              ))}
            </View>
            {selected ? (
              <Card tone="yellow">
                <ThemedText variant="bodyStrong">Selected record</ThemedText>
                <ThemedText>{selected.label}</ThemedText>
                {selected.detail ? <ThemedText>{readableDetail(selected.detail)}</ThemedText> : null}
                {scope === 'transaction' ? <Button variant="quiet" title="View this transaction" onPress={() => router.push({ pathname: '/work/[id]', params: { id: workId } })} /> : null}
                {selectedEdges.length ? selectedEdges.map((edge, index) => (
                  <View key={`${edge.from_id}-${edge.relationship}-${index}`} style={styles.edge}>
                    <ThemedText variant="small">{edge.relationship.replaceAll('_', ' ')} · {edge.status ?? 'recorded'}</ThemedText>
                    {edge.explanation ? <ThemedText variant="small">{edge.explanation}</ThemedText> : null}
                  </View>
                )) : <ThemedText variant="small">No persisted relationship is attached to this node yet.</ThemedText>}
                {selected.type === 'INTEGRITY_FINDING' ? <Button variant="secondary" title="Review action in Income Inbox" onPress={() => router.push('/stage2')} /> : null}
                {scope === 'transaction' && selected.type === 'PAYMENT_CLAIM' ? <>
                  <Button variant="secondary" title="Request response about this payment" loading={busy} onPress={() => void requestPaymentResponse()} />
                  {paymentLink?.paymentId === selected.id ? <View style={styles.paymentQr}>
                    <QRCode value={paymentLink.url} size={180} backgroundColor="#FFFFFF" color="#111827" />
                    <ThemedText selectable variant="small">{paymentLink.url}</ThemedText>
                    <Button variant="quiet" title="Share payment acknowledgment link"
                      onPress={() => void Share.share({ message: `Please review this KANAKKU payment claim: ${paymentLink.url}`, url: paymentLink.url })} />
                    <ThemedText variant="small">A response is a customer assertion with limited authentication, not proof of payment.</ThemedText>
                  </View> : null}
                </> : null}
                {matchedIdentity ? <>
                  <ThemedText variant="small">If this imported row describes another movement, explain why. The original row and claim will remain in history.</ThemedText>
                  <TextInput accessibilityLabel="Reason this payment match is wrong" placeholder="Why is this match wrong?" value={matchReason}
                    onChangeText={setMatchReason} style={styles.filter} maxLength={500} />
                  <Button variant="secondary" title="Reject this match" onPress={() => void disputeMatch()}
                    disabled={matchReason.trim().length < 5 || busy} />
                </> : null}
              </Card>
            ) : null}
            {scope === 'transaction' && graph.activity?.length ? (
              <Card tone="plain">
                <ThemedText variant="bodyStrong">Activity timeline</ThemedText>
                {graph.activity.map((event) => (
                  <View key={`${event.kind}-${event.record_id}`} style={styles.edge}>
                    <ThemedText variant="small">{new Date(event.at).toLocaleString()} · {event.kind.replaceAll('_', ' ')}</ThemedText>
                    <ThemedText variant="small">{event.detail}</ThemedText>
                  </View>
                ))}
              </Card>
            ) : null}
            {graph.limitations.map((item) => <ThemedText key={item} variant="small">• {item}</ThemedText>)}
          </>
        ) : null}
        <Button variant="secondary" title="Refresh graph" loading={busy} onPress={() => void refresh()} />
      </View>
    </StackScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  content: { gap: spacing.md },
  works: { gap: spacing.xs },
  scopes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  filter: { borderWidth: 1, borderColor: '#98A2B3', borderRadius: 8, padding: spacing.sm, color: '#101828' },
  filterShort: { flexGrow: 1, minWidth: 130, borderWidth: 1, borderColor: '#98A2B3', borderRadius: 8, padding: spacing.sm, color: '#101828' },
  statusChoice: { borderWidth: 1, borderColor: '#98A2B3', borderRadius: 8, padding: spacing.xs },
  workChoice: { gap: spacing.xs, padding: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: 14 },
  edge: { gap: 2, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.xs },
  paymentQr: { alignItems: 'center', gap: spacing.sm, padding: spacing.md, backgroundColor: colors.paper, borderRadius: 12 },
  keyRecords: { gap: spacing.xs },
}));
