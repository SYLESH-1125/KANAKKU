import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { G, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import { type TrustGraph, type TrustGraphNode } from '@/api/stage2';
import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { spacing } from '@/theme';

const COLUMN: Record<string, number> = {
  WORKER: 0, OCCUPATION: 1, INCOME_STREAM: 2, COUNTERPARTY: 2,
  WORK_EVENT: 3, PAYMENT_CLAIM: 4, PAYMENT_IDENTITY: 5,
  HOUSEHOLD: 0, HOUSEHOLD_MEMBER: 1, INCOME_DECLARATION: 2, HOUSEHOLD_ASSESSMENT: 3,
  SOURCE_OBSERVATION: 6, EVIDENCE_OBSERVATION: 6, CUSTOMER_ASSERTION: 6,
  INTEGRITY_FINDING: 4, WORKER_RESPONSE: 5,
};

const tone = (relationship: string) => {
  if (relationship === 'CONTRADICTS' || relationship === 'HAS_FINDING') return '#B42318';
  if (relationship === 'POSSIBLY_SAME_AS') return '#B66A08';
  if (relationship === 'REPRESENTS' || relationship === 'SUPPORTS') return '#197A4B';
  if (relationship === 'ALLOCATED_PAYMENT') return '#1769AA';
  return '#667085';
};

export function nodeTypeLabel(type: string): string {
  return ({ WORKER: 'Worker', COUNTERPARTY: 'Customer', OCCUPATION: 'Occupation', INCOME_STREAM: 'Income source', WORK_EVENT: 'Work', PAYMENT_CLAIM: 'Reported payment', PAYMENT_IDENTITY: 'Counted once', SOURCE_OBSERVATION: 'Source record', EVIDENCE_OBSERVATION: 'Receipt', CUSTOMER_ASSERTION: 'Customer response', INTEGRITY_FINDING: 'Needs review', WORKER_RESPONSE: 'Your response', HOUSEHOLD: 'Household', HOUSEHOLD_MEMBER: 'Member', INCOME_DECLARATION: 'Declared income', HOUSEHOLD_ASSESSMENT: 'Household review' } as Record<string, string>)[type] || 'Supporting record';
}

export function nodeCaption(node: TrustGraphNode): string {
  if (node.type === 'PAYMENT_CLAIM') {
    const paise = node.label.match(/(\d+) paise/);
    if (paise) return `Reported ₹${(Number(paise[1]) / 100).toLocaleString('en-IN')}`;
  }
  if (node.type === 'EVIDENCE_OBSERVATION' && node.detail) {
    const paise = node.detail.match(/OCR amount: (\d+) paise/);
    if (paise) return `OCR ₹${(Number(paise[1]) / 100).toLocaleString('en-IN')}`;
  }
  return node.label.length > 20 ? `${node.label.slice(0, 18)}…` : node.label;
}

export function layout(graph: TrustGraph) {
  const slots = new Map<number, number>();
  const positions = new Map<string, { x: number; y: number }>();
  let y = 70;
  for (const level of [...new Set(graph.nodes.map((node) => COLUMN[node.type] ?? 6))].sort((a, b) => a - b)) {
  const group = graph.nodes.filter((node) => (COLUMN[node.type] ?? 6) === level);
  for (const node of group) {
    const column = COLUMN[node.type] ?? 6;
    const index = slots.get(column) ?? 0;
    slots.set(column, index + 1);
    positions.set(node.id, { x: 180, y: y + index * 125 });
  }
  y += group.length * 125;
  }
  return { positions, height: Math.max(280, y) };
}

export function TrustGraphCanvas({ graph: sourceGraph, selected, onSelect }: {
  graph: TrustGraph;
  selected: TrustGraphNode | null;
  onSelect: (node: TrustGraphNode) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [showEvidence, setShowEvidence] = useState(false);
  const [showRecords, setShowRecords] = useState(false);
  const workerOverview = sourceGraph.assessment_status === 'WORKER_SCOPE';
  const graph = useMemo(() => {
    if (showEvidence) return sourceGraph;
    const nodes = sourceGraph.nodes.filter((node) => workerOverview && !showRecords
      ? ['WORKER', 'OCCUPATION', 'INCOME_STREAM'].includes(node.type)
      : !['SOURCE_OBSERVATION', 'EVIDENCE_OBSERVATION', 'CUSTOMER_ASSERTION', 'WORKER_RESPONSE'].includes(node.type));
    const ids = new Set(nodes.map((node) => node.id));
    return { ...sourceGraph, nodes, edges: sourceGraph.edges.filter((edge) => ids.has(edge.from_id) && ids.has(edge.to_id)) };
  }, [sourceGraph, showEvidence, showRecords, workerOverview]);
  const [width, setWidth] = useState(320);
  const { positions, height } = useMemo(() => layout(graph), [graph]);
  const active = new Set(graph.edges.filter((edge) => edge.from_id === selected?.id || edge.to_id === selected?.id)
    .flatMap((edge) => [edge.from_id, edge.to_id]));
  return (
    <View style={{ gap: spacing.xs }} onLayout={(event) => setWidth(event.nativeEvent.layout.width || 320)}>
      <ThemedText variant="bodyStrong">Saved record map · version {graph.aggregate_version}</ThemedText>
      <ThemedText variant="small">Tap a node to inspect its sources and relationships. Scroll to move through the graph.</ThemedText>
      <Button variant="quiet" title={showEvidence ? 'Collapse evidence' : 'Expand supporting evidence'} onPress={() => setShowEvidence((value) => !value)} />
      {workerOverview ? <Button variant="quiet" title={showRecords ? 'Show income sources only' : 'Expand work and payments'} onPress={() => { setShowRecords((value) => !value); setShowEvidence(false); }} /> : null}
      <ScrollView horizontal accessibilityLabel="Financial relationship graph" style={{ maxHeight: 440 }}>
        <ScrollView style={{ maxHeight: 440 }}>
          <Svg width={width * zoom} height={height * width / 360 * zoom} viewBox={`0 0 360 ${height}`}>
            {graph.edges.map((edge, index) => {
              const from = positions.get(edge.from_id);
              const to = positions.get(edge.to_id);
              if (!from || !to) return null;
              const arrowY = to.y - 48;
              return <G key={`${edge.from_id}-${edge.to_id}-${index}`}><Path
                d={`M ${from.x} ${from.y + 48} C ${from.x} ${(from.y + to.y) / 2}, ${to.x} ${(from.y + to.y) / 2}, ${to.x} ${to.y - 48}`} fill="none"
                stroke={tone(edge.relationship)} strokeWidth={active.has(edge.from_id) && active.has(edge.to_id) ? 3 : 1.5}
                strokeDasharray={edge.relationship === 'POSSIBLY_SAME_AS' ? '6 5' : undefined} />
                <Polygon points={`${to.x - 4},${arrowY - 7} ${to.x + 4},${arrowY - 7} ${to.x},${arrowY}`} fill={tone(edge.relationship)} />
              </G>;
            })}
            {graph.nodes.map((node) => {
              const point = positions.get(node.id)!;
              const chosen = selected?.id === node.id;
              const fill = node.type === 'INTEGRITY_FINDING' ? '#FEE4E2' : node.type === 'PAYMENT_IDENTITY' ? '#EEE4FF' : '#EFF8FF';
              return <G key={node.id} onPress={() => onSelect(node)} accessibilityRole="button" accessibilityLabel={`${nodeTypeLabel(node.type)} ${node.label}`}>
                <Rect x={point.x - 110} y={point.y - 48} width={220} height={96} rx={12}
                  fill={fill} stroke={chosen ? '#175CD3' : '#98A2B3'} strokeWidth={chosen ? 3 : 1} />
                <SvgText x={point.x} y={point.y - 9} fontSize={12} textAnchor="middle" fill="#344054">{nodeTypeLabel(node.type)}</SvgText>
                <SvgText x={point.x} y={point.y + 10} fontSize={14} fontWeight="bold" textAnchor="middle" fill="#101828">{nodeCaption(node)}</SvgText>

              </G>;
            })}
          </Svg>
        </ScrollView>
      </ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        <Button variant="secondary" title="Zoom in" onPress={() => setZoom((value) => Math.min(1.6, value + 0.2))} />
        <Button variant="secondary" title="Zoom out" onPress={() => setZoom((value) => Math.max(0.6, value - 0.2))} />
        <Button variant="secondary" title="Reset" onPress={() => setZoom(1)} />
      </View>
      <ThemedText variant="small">● Actor   ▢ Financial record   ◇ Finding   Green: matched/supports   Red: contradiction   Amber dashed: possible match</ThemedText>
      <ScrollView horizontal accessibilityLabel="Accessible graph node selector">
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          {graph.nodes.map((node) => <Pressable key={node.id} accessibilityRole="button"
            accessibilityLabel={`Inspect ${nodeTypeLabel(node.type)} ${node.label}`}
            accessibilityState={{ selected: selected?.id === node.id }}
            onPress={() => onSelect(node)} style={{ borderWidth: 1, borderColor: selected?.id === node.id ? '#175CD3' : '#98A2B3',
              padding: spacing.xs, minHeight: 44, justifyContent: 'center', borderRadius: 8 }}>
            <ThemedText variant="small">{node.label}</ThemedText>
          </Pressable>)}
        </View>
      </ScrollView>
    </View>
  );
}
