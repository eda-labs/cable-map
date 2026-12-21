import { describe, expect, it, vi } from 'vitest';
import { buildEdgeVertices, EDGE_SOLID, EDGE_VERTEX_STRIDE, type EdgeDrawGeometry } from './edgeVertices';

vi.mock('./color', () => ({ resolveRgbColor: () => [1, 0, 0] }));

// a straight 70-unit cable in two segments, joined at x = 35
const cable = (state: EdgeDrawGeometry['state']): EdgeDrawGeometry => ({
  id: 'c', pts: [{ x: 0, y: 0 }, { x: 35, y: 0 }, { x: 70, y: 0 }], n: 3,
  mnx: new Float64Array(3), mny: new Float64Array([1, 1, 1]), ml: new Float64Array([1, 1, 1]),
  kind: 'isl', lldp: 'none', state, cnt: 1, forceOn: false,
});
const DIST = EDGE_VERTEX_STRIDE - 1; // a_dist is the last float of a vertex
const draw = (state: EdgeDrawGeometry['state'], lldpOn: boolean) => {
  const { vertices, vertexCount } = buildEdgeVertices({
    geometry: [cable(state)], tracedEdges: new Set(), traceAny: false, lldpOn, dark: false, lite: true,
  });
  expect(vertices.length).toBe(vertexCount * EDGE_VERTEX_STRIDE);
  const vertex = (v: number) => ({ x: vertices[v * EDGE_VERTEX_STRIDE], dist: vertices[v * EDGE_VERTEX_STRIDE + DIST] });
  return Array.from({ length: vertexCount }, (_, v) => vertex(v));
};

describe('buildEdgeVertices', () => {
  it('gives a down cable its distance along the path while the overlay is on, for the shader to dash', () => {
    const vertices = draw('down', true);
    expect(vertices).toHaveLength(12); // still one quad per segment
    // the distance runs on across the joint between the two segments
    for (const { x, dist } of vertices) expect(dist).toBe(x);
    expect(Math.max(...vertices.map((v) => v.dist))).toBe(70);
  });

  it('marks every other cable, and any cable with the overlay off, as solid', () => {
    for (const vertices of [draw('down', false), draw('degraded', false), draw('up', true)]) {
      expect(vertices).toHaveLength(12);
      expect(vertices.every((v) => v.dist === EDGE_SOLID)).toBe(true);
    }
  });
});
