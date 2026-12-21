import { describe, expect, it } from 'vitest';
import type { Row, Topology } from '../domain/topology/contract';
import { buildGraph } from './build';
import { EP_TOP_GAP } from './constants';
import { switchPortCenter } from './geometry';
import type { SwitchData } from './types';

const edge = (label: string, remoteNode: string): Row =>
  ({ label, desc: '', remoteNode, remotePort: 'eth0', type: 'edge', lldpStatus: 'ok', operationalState: 'Up' });
// a two-row faceplate: odd ports in the top row, even ports in the bottom row
const leaf = (name: string, table: Row[]) => ({ name, platform: '7220 IXR-D3L', os: 'srl', role: 'leaf', table });

const topology: Topology = {
  nodes: [
    leaf('leaf-top', [edge('ethernet-1-3', 'srv-a'), edge('ethernet-1-4', 'srv-b')]),
    leaf('leaf-bottom', [edge('ethernet-1-4', 'srv-c'), edge('ethernet-1-6', 'srv-d')]),
  ],
  links: [], lags: {}, labels: {},
};

describe('server chip placement', () => {
  const graph = buildGraph(topology, { compact: false, tiered: false });
  const node = (id: string) => graph.nodes.find((n) => n.id === id)!;
  // where each chip cable's horizontal run sits (halfway from port to chip), relative to the switch's bottom edge
  const runsBelow = (leafId: string) => graph.edges.filter((e) => e.source === leafId).map((e) => {
    const sw = node(leafId), chip = node(e.target);
    const port = (sw.data as SwitchData).ports.find((p) => p.cableId === e.id)!;
    const portY = sw.position.y + switchPortCenter(sw.data as SwitchData, port.port, port.channel)!.y;
    return (portY + chip.position.y) / 2 - (sw.position.y + sw.height!);
  });
  const chipGap = (leafId: string) => {
    const sw = node(leafId);
    return Math.min(...graph.edges.filter((e) => e.source === leafId).map((e) => node(e.target).position.y)) - (sw.position.y + sw.height!);
  };

  it('starts the chips low enough that the cable run from a top-row port clears the switch', () => {
    expect(chipGap('leaf-top')).toBeGreaterThan(EP_TOP_GAP);
    for (const below of runsBelow('leaf-top')) expect(below).toBeGreaterThanOrEqual(5);
  });

  it('keeps the usual gap under a switch cabled only from its bottom row', () => {
    expect(chipGap('leaf-bottom')).toBe(EP_TOP_GAP);
    for (const below of runsBelow('leaf-bottom')) expect(below).toBeGreaterThan(0);
  });

  it('spaces the stacked leaf rows of a pod so the chips of one clear the next', () => {
    // an eight-row faceplate cabled from its top row; the ninth leaf wraps to a second row
    const table = [1, 2, 3, 4].map((n) => edge(`ethernet-1-${n}`, `srv-${n}`));
    const nodes = Array.from({ length: 9 }, (_, i) => ({ ...leaf(`leaf${i + 1}`, table), platform: '7220 IXR-H2' }));
    const pod = buildGraph({ ...topology, nodes }, { compact: false, tiered: true });
    const chips = pod.nodes.filter((n) => n.id.startsWith('ep|leaf1|'));
    expect(chips).toHaveLength(4);
    const secondRow = pod.nodes.find((n) => n.id === 'leaf9')!.position.y;
    for (const chip of chips) expect(chip.position.y + chip.height!).toBeLessThan(secondRow);
  });
});
