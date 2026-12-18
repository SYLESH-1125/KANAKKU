import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Rect, Text as SvgText } from 'react-native-svg';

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

function layout(graph: TrustGraph) {
  const slots = new Map<number, number>();
  const positions = new Map<string, { x: number; y: number }>();
  for (const node of graph.nodes) {
    const column = COLUMN[node.type] ?? 6;
    const index = slots.get(column) ?? 0;
    slots.set(column, index + 1);
    positions.set(node.id, { x: 100 + column * 180, y: 85 + index * 120 });
  }
  return { positions, height: Math.max(280, 170 + Math.max(...slots.values(), 0) * 120) };
}

export function TrustGraphCanvas({ graph, selected, onSelect }: {
  graph: TrustGraph;
  selected: TrustGraphNode | null;
  onSelect: (node: TrustGraphNode) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const { positions, height } = useMemo(() => layout(graph), [graph]);
  const active = new Set(graph.edges.filter((edge) => edge.from_id === selected?.id || edge.to_id === selected?.id)
    .flatMap((edge) => [edge.from_id, edge.to_id]));
  return (
    <View style={{ gap: spacing.xs }}>
      <ThemedText variant="bodyStrong">Saved record map · version {graph.aggregate_version}</ThemedText>
      <ThemedText variant="small">Tap a node to inspect its sources and relationships. Scroll to move through the graph.</ThemedText>
      <ScrollView horizontal accessibilityLabel="Financial relationship graph" style={{ maxHeight: 440 }}>
        <ScrollView style={{ maxHeight: 440 }}>
          <Svg width={1320 * zoom} height={height * zoom} viewBox={`0 0 1320 ${height}`}>
            {graph.edges.map((edge, index) => {
              const from = positions.get(edge.from_id);
              const to = positions.get(edge.to_id);
              if (!from || !to) return null;
              return <Line key={`${edge.from_id}-${edge.to_id}-${index}`}
                x1={from.x + 58} y1={from.y} x2={to.x - 58} y2={to.y}
                stroke={tone(edge.relationship)} strokeWidth={active.has(edge.from_id) && active.has(edge.to_id) ? 3 : 1.5}
                strokeDasharray={edge.relationship === 'POSSIBLY_SAME_AS' ? '6 5' : undefined} />;
            })}
            {graph.nodes.map((node) => {
              const point = positions.get(node.id)!;
              const chosen = selected?.id === node.id;
              const fill = node.type === 'INTEGRITY_FINDING' ? '#FEE4E2' : node.type === 'PAYMENT_IDENTITY' ? '#D1FADF' : '#EFF8FF';
              return <G key={node.id} onPress={() => onSelect(node)} accessibilityRole="button" accessibilityLabel={`${node.type} ${node.label}`}>
                {node.type === 'WORKER' || node.type === 'COUNTERPARTY' ?
                  <Circle cx={point.x} cy={point.y} r={54} fill={fill} stroke={chosen ? '#175CD3' : '#98A2B3'} strokeWidth={chosen ? 3 : 1} /> :
                  node.type === 'INTEGRITY_FINDING' ?
                    <Polygon points={`${point.x},${point.y - 52} ${point.x + 62},${point.y} ${point.x},${point.y + 52} ${point.x - 62},${point.y}`}
                      fill={fill} stroke={chosen ? '#B42318' : '#98A2B3'} strokeWidth={chosen ? 3 : 1} /> :
                    <Rect x={point.x - 64} y={point.y - 48} width={128} height={96} rx={node.type === 'PAYMENT_CLAIM' ? 28 : 12}
                      fill={fill} stroke={chosen ? '#175CD3' : '#98A2B3'} strokeWidth={chosen ? 3 : 1} />}
                <SvgText x={point.x} y={point.y - 9} fontSize={10} textAnchor="middle" fill="#344054">{node.type.replaceAll('_', ' ').slice(0, 19)}</SvgText>
                <SvgText x={point.x} y={point.y + 10} fontSize={11} fontWeight="bold" textAnchor="middle" fill="#101828">{nodeCaption(node)}</SvgText>
                <SvgText x={point.x} y={point.y + 27} fontSize={9} textAnchor="middle" fill="#475467">{(node.status ?? '').replaceAll('_', ' ').slice(0, 22)}</SvgText>
              </G>;
            })}
          </Svg>
        </ScrollView>
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: spacing.xs }}>
        <Button variant="secondary" title="Zoom in" onPress={() => setZoom((value) => Math.min(1.6, value + 0.2))} />
        <Button variant="secondary" title="Zoom out" onPress={() => setZoom((value) => Math.max(0.6, value - 0.2))} />
        <Button variant="secondary" title="Reset" onPress={() => setZoom(1)} />
      </View>
      <ThemedText variant="small">● Actor   ▢ Financial record   ◇ Finding   Green: matched/supports   Red: contradiction   Amber dashed: possible match</ThemedText>
      <ScrollView horizontal accessibilityLabel="Accessible graph node selector">
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          {graph.nodes.map((node) => <Pressable key={node.id} accessibilityRole="button"
            accessibilityLabel={`${node.type.replaceAll('_', ' ')} ${node.label}`}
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
