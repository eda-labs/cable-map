import { describe, expect, it } from 'vitest';
import type { Row, Topology } from '../domain/topology/contract';
import { buildGraph } from './build';
import { linkDetails } from './linkDetails';

const row = (label: string, operationalState: string, rest: Partial<Row>): Row =>
  ({ label, desc: '', remoteNode: '', remotePort: '', type: 'edge', lldpStatus: 'ok', operationalState, ...rest });
const isl = (label: string, state: string, remoteNode: string, remotePort: string, rest: Partial<Row> = {}): Row =>
  row(label, state, { type: 'interSwitch', remoteNode, remotePort, ...rest });

const topology: Topology = {
  nodes: [
    {
      name: 'leaf1', platform: '7220 IXR-D3L', os: 'srl', role: 'leaf',
      table: [
        isl('ethernet-1-1', 'Up', 'spine1', 'ethernet-1-7', { desc: 'uplink', lldpStatus: 'mismatch' }),
        isl('ethernet-1-3', 'Up', 'spine1', 'ethernet-1-3', { lag: 'lag-isl' }),
        isl('ethernet-1-4', 'Down', 'spine1', 'ethernet-1-4', { lag: 'lag-isl', lldpStatus: 'none' }),
        row('ethernet-1-12', 'Up', { remoteNode: 'host', remotePort: 'eth0' }),
        row('ethernet-1-13', 'Up', { remoteNode: 'seen', remotePort: 'eth3', peer: 'ethernet-1-13', lldpStatus: 'present' }),
        row('ethernet-1-20', 'Up', { remoteNode: 'srv', remotePort: 'eth1', lag: 'lag-srv' }),
      ],
    },
    {
      name: 'spine1', platform: '7220 IXR-D5', os: 'srl', role: 'spine',
      table: [
        isl('ethernet-1-7', 'Down', 'leaf1', 'ethernet-1-1', { lldpStatus: 'none' }),
        isl('ethernet-1-3', 'Up', 'leaf1', 'ethernet-1-3', { lag: 'lag-isl' }),
        isl('ethernet-1-4', 'Up', 'leaf1', 'ethernet-1-4', { lag: 'lag-isl' }),
      ],
    },
  ],
  links: [],
  lags: {
    'lag-isl': { name: 'lag-isl', lacp: true, isl: true, multihomed: false, mode: '', members: [], nodes: ['leaf1', 'spine1'] },
    'lag-srv': { name: 'lag-srv', lacp: true, isl: false, multihomed: false, mode: '', members: [], nodes: ['leaf1'] },
  },
  labels: {},
};

describe('link details for the hover popover', () => {
  const graph = buildGraph(topology, { compact: false, tiered: false });
  const detailsOf = (match: (id: string) => boolean) =>
    linkDetails(graph.edges.find((e) => match(e.id))!.id, graph.nodes, graph.edges)!;

  it('gives both ends of an inter-switch cable what their own port reports', () => {
    const d = detailsOf((id) => id.startsWith('isl|'));
    expect(d.kind).toBe('isl');
    expect(d.state).toBe('down');
    // the cable shows a mismatch that only one of its ends reports, whichever end that is
    for (const nodes of [topology.nodes, topology.nodes.toReversed()]) {
      const cable = buildGraph({ ...topology, nodes }, { compact: false, tiered: false }).edges.find((e) => e.id.startsWith('isl|'))!;
      expect((cable.data as { lldp?: string }).lldp).toBe('mismatch');
    }
    expect(d.members).toEqual([[
      { node: 'leaf1', port: 'ethernet-1-1', state: 'up', lldp: 'mismatch', desc: 'uplink' },
      { node: 'spine1', port: 'ethernet-1-7', state: 'down', lldp: 'none', desc: undefined },
    ]]);
  });

  it('lists every member of a bundle, each paired with its own far port', () => {
    const d = detailsOf((id) => id.startsWith('isllag|'));
    expect(d.state).toBe('degraded');
    expect(d.members.map(([a, b]) => [a.port, a.state, b.port, b.state])).toEqual([
      ['ethernet-1-3', 'up', 'ethernet-1-3', 'up'],
      ['ethernet-1-4', 'down', 'ethernet-1-4', 'up'],
    ]);
  });

  it('names the server end of an edge cable without a state', () => {
    const d = detailsOf((id) => id === 'stub|leaf1|12');
    expect(d.kind).toBe('edge');
    expect(d.lag).toBeUndefined();
    expect(d.members).toEqual([[
      { node: 'leaf1', port: 'ethernet-1-12', state: 'up', lldp: 'ok', desc: undefined },
      { node: 'host', port: 'eth0' },
    ]]);
  });

  it('names a server by the neighbour seen on the port over the name taken from the link', () => {
    expect(detailsOf((id) => id === 'stub|leaf1|13').members[0][1]).toEqual({ node: 'seen', port: 'eth3' });
  });

  it('names the server and the bond of a LAG member cable', () => {
    const d = detailsOf((id) => id === 'stub|leaf1|20');
    expect([d.kind, d.lag, d.members[0][1]]).toEqual(['lag', 'lag-srv', { node: 'srv', port: 'eth1' }]);
  });

  it('has nothing for an unknown cable', () => {
    expect(linkDetails('nope', graph.nodes, graph.edges)).toBeNull();
  });
});
