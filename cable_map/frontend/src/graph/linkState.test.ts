import { describe, expect, it } from 'vitest';
import type { Row, Topology } from '../domain/topology/contract';
import { groupState, linkStateOf } from '../domain/topology/linkState';
import { buildGraph } from './build';
import { cageInfo, occupiedCages } from './cages';
import { CABLE_COLOR, OVERLAY_COLOR, cableLldp, linkColor, linkDashed, overlayStatus, worseLldp } from './constants';
import type { CableEdgeData, EndpointData, PortInfo, SwitchData } from './types';

const row = (label: string, operationalState: string | undefined, rest: Partial<Row>): Row =>
  ({ label, desc: '', remoteNode: '', remotePort: '', type: 'edge', lldpStatus: 'ok', operationalState, ...rest });
const isl = (label: string, state: string | undefined, remoteNode: string, remotePort: string, lag?: string): Row =>
  row(label, state, { type: 'interSwitch', remoteNode, remotePort, lag });
const channel = (n: number, state: PortInfo['state'], lldp: PortInfo['lldp']): PortInfo =>
  ({ port: '1', channel: n, kind: 'edge', side: 'bottom', remote: '', remotePort: '', desc: '', cableId: `c${n}`, state, lldp });

const topology: Topology = {
  nodes: [
    {
      name: 'leaf1', platform: '7220 IXR-D3L', os: 'srl', role: 'leaf',
      table: [
        isl('ethernet-1-1', 'Up', 'spine1', 'ethernet-1-1'),
        isl('ethernet-1-2', 'Up', 'spine1', 'ethernet-1-2'),
        isl('ethernet-1-3', 'Up', 'spine1', 'ethernet-1-3', 'lag-isl'),
        isl('ethernet-1-4', 'Degraded', 'spine1', 'ethernet-1-4', 'lag-isl'),
        row('ethernet-1-10', 'Up', { lag: 'lag-srv', remoteNode: 'srv', remotePort: 'eth0' }),
        row('ethernet-1-11', 'Down', { lag: 'lag-srv', remoteNode: 'srv', remotePort: 'eth1', lldpStatus: 'none' }),
        row('ethernet-1-12', undefined, { remoteNode: 'host', remotePort: 'eth0' }),
      ],
    },
    {
      name: 'spine1', platform: '7220 IXR-D5', os: 'srl', role: 'spine',
      table: [
        isl('ethernet-1-1', 'Up', 'leaf1', 'ethernet-1-1'),
        isl('ethernet-1-2', 'Down', 'leaf1', 'ethernet-1-2'),
        isl('ethernet-1-3', 'Up', 'leaf1', 'ethernet-1-3', 'lag-isl'),
        isl('ethernet-1-4', 'Up', 'leaf1', 'ethernet-1-4', 'lag-isl'),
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

describe('link state on the canvas graph', () => {
  const graph = buildGraph(topology, { compact: false, tiered: false });
  const portsOf = (node: string) => (graph.nodes.find((n) => n.id === node)!.data as SwitchData).ports;
  const portState = (node: string, port: string) => portsOf(node).find((p) => p.port === port)?.state;
  const cableState = (match: (id: string) => boolean) =>
    (graph.edges.find((e) => match(e.id))!.data as { state?: string }).state;

  it('folds the reported state to up, degraded, down or unknown', () => {
    expect(['Up', 'Degraded', 'Down', 'Unknown', 'N/A', undefined].map(linkStateOf))
      .toEqual(['up', 'degraded', 'down', 'unknown', 'unknown', 'unknown']);
  });

  it('gives each port its own state', () => {
    expect(portState('leaf1', '2')).toBe('up');
    expect(portState('spine1', '2')).toBe('down');
    expect(portState('leaf1', '12')).toBe('unknown');
  });

  it('marks a single cable with the worse of its two ends', () => {
    expect(cableState((id) => id.includes('leaf1:ethernet-1-1'))).toBe('up');
    expect(cableState((id) => id.includes('leaf1:ethernet-1-2'))).toBe('down');
  });

  it('marks a bundle or bond with a failed member as degraded, and as down only when all have failed', () => {
    expect(cableState((id) => id.startsWith('isllag|'))).toBe('degraded');
    const bond = graph.nodes.find((n) => n.id === 'ep|lag-srv')!.data as EndpointData;
    expect(bond.state).toBe('degraded');
    expect(groupState(['down', 'down'])).toBe('down');
    expect(groupState(['down', 'up'])).toBe('degraded');
    expect(groupState(['up', 'unknown'])).toBe('unknown');
    expect(groupState(['up', 'up'])).toBe('up');
    expect(cableState((id) => id === 'stub|leaf1|10')).toBe('up');
    expect(cableState((id) => id === 'stub|leaf1|11')).toBe('down');
  });

  it('gives a bundled cable the same LLDP result as a single one when only one end reports it', () => {
    const cableLldpOf = (lag?: string) => {
      const [leaf, spine] = topology.nodes;
      const end = (node: string, lldpStatus: Row['lldpStatus']) => ({ ...isl('ethernet-1-3', 'Up', node, 'ethernet-1-3', lag), lldpStatus });
      const oneSided: Topology = {
        ...topology,
        nodes: [{ ...leaf, table: [end('spine1', 'ok')] }, { ...spine, table: [end('leaf1', 'none')] }],
      };
      return (buildGraph(oneSided, { compact: false, tiered: false }).edges[0].data as CableEdgeData).lldp;
    };
    expect([cableLldpOf(), cableLldpOf('lag-isl')]).toEqual(['ok', 'ok']);
  });

  it('gives a breakout cage the state and LLDP result of all its channels', () => {
    const cage = cageInfo([channel(1, 'up', 'ok'), channel(2, 'down', 'none'), channel(3, 'up', 'mismatch')]);
    expect([cage.state, cage.lldp]).toEqual(['degraded', 'mismatch']);
    expect(cageInfo([channel(1, 'down', 'none'), channel(2, 'down', 'none')]).state).toBe('down');
    expect(occupiedCages([channel(1, 'up', 'ok'), channel(2, 'down', 'ok'), { ...channel(1, 'up', 'ok'), port: '2' }])
      .map((c) => [c.port, c.state])).toEqual([['1', 'degraded'], ['2', 'up']]);
  });

  it('lets a link that is not up override its LLDP result in the overlay', () => {
    expect(overlayStatus('ok', 'down')).toBe('down');
    expect(overlayStatus('mismatch', 'degraded')).toBe('degraded');
    expect(overlayStatus('mismatch', 'up')).toBe('mismatch');
    expect(overlayStatus('ok', 'unknown')).toBe('ok');
    expect(overlayStatus(undefined, undefined)).toBe('none');
  });

  it('colours and dashes a link by one rule: its cable kind, or its status while the overlay is on', () => {
    expect(linkColor('isl', false, 'mismatch', 'down')).toBe(CABLE_COLOR.isl);
    expect(linkColor('isl', true, 'ok', 'down')).toBe(OVERLAY_COLOR.down);
    expect(linkColor('edge', true, 'mismatch', 'up')).toBe(OVERLAY_COLOR.mismatch);
    expect([linkDashed(true, 'ok', 'down'), linkDashed(false, 'ok', 'down'), linkDashed(true, 'ok', 'degraded')]).toEqual([true, false, true]);
  });

  it('tells an unchecked neighbour from a degraded link of the same colour by its solid line', () => {
    expect(linkColor('edge', true, 'present', 'up')).toBe(linkColor('edge', true, 'ok', 'degraded'));
    expect([linkDashed(true, 'present', 'up'), linkDashed(true, 'present', 'degraded')]).toEqual([false, true]);
    expect([cableLldp('present', 'ok'), cableLldp('none', 'present'), cableLldp('present', 'mismatch')]).toEqual(['ok', 'present', 'mismatch']);
    expect(worseLldp('ok', 'present')).toBe('present');
  });
});
