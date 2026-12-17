import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { getTrustGraph, getTrustGraphWork, type GraphWork, type TrustGraph, type TrustGraphNode } from '@/api/stage2';
import { useSession } from '@/account/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { StackScreen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { makeStyles, spacing, useColors } from '@/theme';

const money = (paise: number | null) => paise === null ? 'Unknown' : `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function TrustGraphScreen() {
  const styles = useStyles();
  const colors = useColors();
  const token = useSession((state) => state.session)?.token;
  const [works, setWorks] = useState<GraphWork[]>([]);
  const [workId, setWorkId] = useState('');
  const [graph, setGraph] = useState<TrustGraph | null>(null);
  const [selected, setSelected] = useState<TrustGraphNode | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const loadGraph = useCallback(async (id: string) => {
    if (!token || !id) return;
    setBusy(true);
    try {
      const result = await getTrustGraph(token, id);
      setGraph(result);
      setSelected(result.nodes[0] ?? null);
      setProblem('');
    } catch {
      setProblem('Could not load this saved relationship graph. Refresh when connected.');
      setGraph(null);
    } finally {
      setBusy(false);
    }
  }, [token]);

  const refresh = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      const rows = await getTrustGraphWork(token);
      setWorks(rows);
      setProblem('');
      const chosen = rows.some((row) => row.work_event_id === workId) ? workId : rows[0]?.work_event_id ?? '';
      setWorkId(chosen);
      if (chosen) await loadGraph(chosen);
      else setGraph(null);
    } catch {
      setProblem('Could not load saved work assessments. Your financial records are unchanged.');
    } finally {
      setBusy(false);
    }
  }, [loadGraph, token, workId]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void getTrustGraphWork(token).then(async (rows) => {
      if (!active) return;
      setWorks(rows);
      const firstId = rows[0]?.work_event_id ?? '';
      setWorkId(firstId);
      if (firstId) {
        const result = await getTrustGraph(token, firstId);
        if (active) {
          setGraph(result);
          setSelected(result.nodes[0] ?? null);
        }
      }
    }).catch(() => {
      if (active) setProblem('Could not load saved work assessments. Your financial records are unchanged.');
    });
    return () => { active = false; };
  }, [token]);

  const selectedEdges = graph?.edges.filter((edge) => edge.from_id === selected?.id || edge.to_id === selected?.id) ?? [];
  const nodeLabel = (id: string) => graph?.nodes.find((node) => node.id === id)?.label ?? id;

  return (
    <StackScreen>
      <View style={styles.content}>
        <ThemedText variant="title" role="heading">TrustGraph</ThemedText>
        <ThemedText>Relationships built from your saved claims and Stage 2 observations. This is an evidence review, not an income certification.</ThemedText>
        {problem ? <ThemedText accessibilityRole="alert">{problem}</ThemedText> : null}
        {!token ? <ThemedText>Sign in to view your saved records.</ThemedText> : null}
        {token && !busy && works.length === 0 ? <ThemedText>No assessed work records are available yet.</ThemedText> : null}
        <View style={styles.works}>
          {works.map((work) => (
            <Pressable
              key={work.work_event_id}
              accessibilityRole="button"
              accessibilityState={{ selected: work.work_event_id === workId }}
              onPress={() => { setWorkId(work.work_event_id); void loadGraph(work.work_event_id); }}
              style={[styles.workChoice, work.work_event_id === workId && { borderColor: colors.brand, backgroundColor: colors.lime }]}
            >
              <ThemedText variant="bodyStrong">{work.occupation ?? 'Work'} · {money(work.reported_received_paise)} received</ThemedText>
              <ThemedText variant="small">Work value {money(work.work_value_paise)} · {work.work_date ?? 'date unknown'} · v{work.aggregate_version}</ThemedText>
            </Pressable>
          ))}
        </View>
        {busy && !graph ? <ThemedText>Loading saved relationships…</ThemedText> : null}
        {graph ? (
          <>
            <Card tone="plain">
              <ThemedText variant="bodyStrong">Saved record map · version {graph.aggregate_version}</ThemedText>
              <ThemedText variant="small">{graph.nodes.length} records · {graph.edges.length} relationships · {graph.assessment_status.replaceAll('_', ' ')}</ThemedText>
              <View style={styles.nodes}>
                {graph.nodes.map((node) => (
                  <View key={node.id} style={styles.nodeColumn}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: selected?.id === node.id }}
                      onPress={() => setSelected(node)}
                      style={[styles.node, selected?.id === node.id && { borderColor: colors.brand, backgroundColor: colors.sky }]}
                    >
                      <ThemedText variant="small">{node.type.replaceAll('_', ' ')}</ThemedText>
                      <ThemedText variant="bodyStrong">{node.label}</ThemedText>
                      {node.status ? <ThemedText variant="small">{node.status.replaceAll('_', ' ')}</ThemedText> : null}
                    </Pressable>
                  </View>
                ))}
              </View>
            </Card>
            <Card tone="plain">
              <ThemedText variant="bodyStrong">Persisted relationships</ThemedText>
              {graph.edges.map((edge, index) => (
                <Pressable
                  key={`${edge.from_id}-${edge.relationship}-${index}`}
                  accessibilityRole="button"
                  onPress={() => setSelected(graph.nodes.find((node) => node.id === edge.from_id) ?? null)}
                  style={styles.edge}
                >
                  <ThemedText variant="small">{nodeLabel(edge.from_id)} → {edge.relationship.replaceAll('_', ' ')} → {nodeLabel(edge.to_id)}</ThemedText>
                  <ThemedText variant="small">{edge.status ?? 'recorded'}</ThemedText>
                </Pressable>
              ))}
            </Card>
            {selected ? (
              <Card tone="yellow">
                <ThemedText variant="bodyStrong">Selected record</ThemedText>
                <ThemedText>{selected.label}</ThemedText>
                {selected.detail ? <ThemedText>{selected.detail}</ThemedText> : null}
                <ThemedText variant="small">ID {selected.id}</ThemedText>
                {selectedEdges.length ? selectedEdges.map((edge, index) => (
                  <View key={`${edge.from_id}-${edge.relationship}-${index}`} style={styles.edge}>
                    <ThemedText variant="small">{edge.relationship.replaceAll('_', ' ')} · {edge.status ?? 'recorded'}</ThemedText>
                    {edge.explanation ? <ThemedText variant="small">{edge.explanation}</ThemedText> : null}
                  </View>
                )) : <ThemedText variant="small">No persisted relationship is attached to this node yet.</ThemedText>}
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
  workChoice: { gap: spacing.xs, padding: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: 14 },
  nodes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  nodeColumn: { width: '48%' },
  node: { minHeight: 96, gap: 2, padding: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: 12 },
  edge: { gap: 2, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.xs },
}));
