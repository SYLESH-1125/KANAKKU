import { layout, nodeTypeLabel } from './trust-graph-canvas';
import type { TrustGraph } from '@/api/stage2';

test('narrow graph keeps node bounds inside viewport and prevents overlap', () => {
  const graph = { nodes: Array.from({ length: 14 }, (_, index) => ({ id: String(index), type: index < 2 ? 'WORK_EVENT' : 'PAYMENT_CLAIM' })) } as TrustGraph;
  const { positions } = layout(graph);
  const points = [...positions.values()];
  for (const point of points) {
    expect(point.x - 110).toBeGreaterThanOrEqual(0);
    expect(point.x + 110).toBeLessThanOrEqual(360);
  }
  for (let index = 1; index < points.length; index++) expect(points[index].y - points[index - 1].y).toBeGreaterThanOrEqual(96);
  expect(nodeTypeLabel('PAYMENT_IDENTITY')).toBe('Counted once');
});
