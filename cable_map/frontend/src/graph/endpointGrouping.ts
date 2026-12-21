import type { Edge as RFEdge } from '@xyflow/react';
import { breakoutChannel, edaPhysicalAlias, shortPortLabel } from '../domain/ports/interfaceNames';
import type { LagInfo, LldpStatus, Row } from '../domain/topology/contract';
import { groupState, linkStateOf, worseState, type LinkState } from '../domain/topology/linkState';
import { cableLldp, worseLldp } from './constants';
import { compactSwitchHandle, portHandle } from './geometry';
import type { CableEdgeData, CableKind, EndpointData, GraphEndpoint, PortInfo } from './types';

type EndpointMember = {
  port: string;
  channel?: number;
  desc: string;
  remotePort: string;
  label: string;
  lldp: LldpStatus;
  state: LinkState;
};

type EndpointAccum = {
  key: string;
  label: string;
  full: string;
  lagName?: string;
  portsByNode: Map<string, EndpointMember[]>;
};

type IslBundle = {
  id: string;
  child: string;
  parent: string;
  side: 'top' | 'bottom';
  cables: Map<string, { state: LinkState; lldp: LldpStatus; childPort: string; parentPort: string; childChannel?: number; parentChannel?: number; childLabel: string; parentLabel: string }>;
};

export type EndpointGroups = Map<string, EndpointAccum>;
export type IslBundles = Map<string, IslBundle>;

export type LinkAdjacency = (id: string, a: string, b: string, ports: string[]) => void;
export type LagLookup = (name?: string) => LagInfo | undefined;
export type PortsLookup = (node: string) => PortInfo[];
export type SwitchHandleLookup = (node: string, remote: string, target?: boolean) => string | null;

// Strip "leafN-" prefix and "-peer" suffix to a compact endpoint label.
export function shortEndpoint(leafId: string, remote: string): string {
  let s = remote.startsWith(`${leafId}-`) ? remote.slice(leafId.length + 1) : remote;
  s = s.replace(/-peer$/, '');
  return s;
}

export function addEndpointMember(groups: EndpointGroups, node: string, row: Row, port: string, remoteName: string) {
  const key = row.lag ?? `${node}|${row.label}`; // LAG members share one key; plain edges key per-port
  const accum = groups.get(key) ?? groups.set(key, {
    key,
    label: shortEndpoint(node, remoteName),
    full: row.lag ?? remoteName,
    lagName: row.lag,
    portsByNode: new Map(),
  }).get(key)!;
  (accum.portsByNode.get(node) ?? accum.portsByNode.set(node, []).get(node)!)
    .push({
      port,
      channel: breakoutChannel(row.label) ?? undefined,
      desc: row.desc,
      remotePort: row.remotePort,
      label: row.label,
      lldp: row.lldpStatus ?? 'none',
      state: linkStateOf(row.operationalState),
    });
}

export function addCompactEndpointPort({
  node,
  row,
  port,
  remoteName,
  lag,
  ports,
}: {
  node: string;
  row: Row;
  port: string;
  remoteName: string;
  lag?: LagInfo;
  ports: PortInfo[];
}) {
  const kind: CableKind = lag?.multihomed ? 'mlag' : row.lag ? 'lag' : 'edge';
  const channel = breakoutChannel(row.label) ?? undefined;
  const sid = `stub|${node}|${port}${channel ? `_${channel}` : ''}`;
  ports.push({
    port,
    channel,
    interfaceLabel: row.label,
    physicalAlias: edaPhysicalAlias(row.label) ?? undefined,
    kind,
    side: 'bottom',
    remote: shortEndpoint(node, remoteName),
    remotePort: row.remotePort,
    desc: row.desc,
    cableId: sid,
    lldp: row.lldpStatus ?? 'none',
    state: linkStateOf(row.operationalState),
  });
}

export function canonicalIslCableId(node: string, row: Row): string {
  const ends = [`${node}:${row.remotePort}`, `${row.remoteNode}:${row.label}`].toSorted();
  return `isl|${ends[0]}|${ends[1]}`;
}

export function addIslBundleMember({
  bundles,
  node,
  row,
  side,
  localPort,
  remotePort,
  localChannel,
  remoteChannel,
}: {
  bundles: IslBundles;
  node: string;
  row: Row;
  side: 'top' | 'bottom';
  localPort: string;
  remotePort: string;
  localChannel?: number;
  remoteChannel?: number;
}): string {
  const cableId = canonicalIslCableId(node, row);
  const bid = `isllag|${row.lag!.replace(/^lag-/, '').replace(/-(local|remote)$/, '')}`;
  const [a, b] = [node, row.remoteNode].toSorted();
  const aPort = a === node ? localPort : remotePort;
  const bPort = a === node ? remotePort : localPort;
  const aChannel = a === node ? localChannel : remoteChannel;
  const bChannel = a === node ? remoteChannel : localChannel;
  const bundle = bundles.get(bid) ?? bundles.set(bid, {
    id: bid,
    child: a,
    parent: b,
    side,
    cables: new Map(),
  }).get(bid)!;
  const farRow = bundle.cables.get(cableId); // set when the cable's other end was added first
  const lldp = row.lldpStatus ?? 'none';
  const state = linkStateOf(row.operationalState);
  bundle.cables.set(cableId, {
    state: farRow ? worseState(farRow.state, state) : state,
    lldp: farRow ? cableLldp(farRow.lldp, lldp) : lldp,
    childPort: aPort,
    parentPort: bPort,
    childChannel: aChannel,
    parentChannel: bChannel,
    childLabel: shortPortLabel(a === node ? row.label : row.remotePort),
    parentLabel: shortPortLabel(a === node ? row.remotePort : row.label),
  });
  return bid;
}

export function realizeIslBundles({
  bundles,
  fast,
  switchHandle,
  rfEdges,
  link,
}: {
  bundles: IslBundles;
  fast: boolean;
  switchHandle: SwitchHandleLookup;
  rfEdges: RFEdge[];
  link: LinkAdjacency;
}) {
  for (const b of bundles.values()) {
    const cables = [...b.cables.values()].toSorted((x, y) => x.childPort.localeCompare(y.childPort, undefined, { numeric: true }));
    const rep = cables[0];
    rfEdges.push({
      id: b.id,
      source: b.child,
      target: b.parent,
      type: 'cable',
      sourceHandle: switchHandle(b.child, b.parent) ?? portHandle(rep.childPort, rep.childChannel),
      targetHandle: switchHandle(b.parent, b.child, true) ?? `${portHandle(rep.parentPort, rep.parentChannel)}t`,
      data: {
        kind: 'isl',
        a: cables.map((c) => c.childLabel).join(', '),
        b: cables.map((c) => c.parentLabel).join(', '),
        count: cables.length,
        lldp: cables.map((c) => c.lldp).reduce(worseLldp),
        state: groupState(cables.map((c) => c.state)),
        fast,
      } satisfies CableEdgeData,
    });
    link(b.id, b.child, b.parent, cables.flatMap((c) => [
      `${b.child}:${c.childPort}${c.childChannel ? `_${c.childChannel}` : ''}`,
      `${b.parent}:${c.parentPort}${c.parentChannel ? `_${c.parentChannel}` : ''}`,
    ]));
  }
}

export function realizeEndpointGroups({
  groups,
  compact,
  lagOf,
  portsOf,
  rfEdges,
  search,
  link,
}: {
  groups: EndpointGroups;
  compact: boolean;
  lagOf: LagLookup;
  portsOf: PortsLookup;
  rfEdges: RFEdge[];
  search: Map<string, string>;
  link: LinkAdjacency;
}): GraphEndpoint[] {
  const endpoints: GraphEndpoint[] = [];

  for (const a of groups.values()) {
    const leaves = [...a.portsByNode.keys()];
    const total = [...a.portsByNode.values()].reduce((s, m) => s + m.length, 0);
    const lag = lagOf(a.lagName);
    const kind: EndpointData['kind'] = a.lagName ? (lag?.multihomed ? 'mlag' : 'lag') : 'edge';
    const epId = `ep|${a.key}`;
    const allMembers = [...a.portsByNode.values()].flat();
    const remotePort = allMembers[0].remotePort;
    const epLldp = allMembers.reduce<LldpStatus>((acc, m) => worseLldp(acc, m.lldp), 'ok');
    const epState = groupState(allMembers.map((m) => m.state));
    endpoints.push({
      id: epId,
      leaves,
      data: {
        label: a.label,
        full: a.full,
        remotePort,
        kind,
        members: total,
        leaves,
        lacp: lag?.lacp,
        mode: lag?.mode,
        lldp: epLldp,
        state: epState,
      },
    });
    const labels = allMembers.flatMap((x) => {
      const alias = edaPhysicalAlias(x.label);
      return alias ? [x.label, alias] : [x.label];
    });
    search.set(epId, [a.label, a.full, remotePort, ...labels].join(' ').toLowerCase());

    for (const [node, members] of a.portsByNode) {
      for (const m of members) {
        const sid = `stub|${node}|${m.port}${m.channel ? `_${m.channel}` : ''}`;
        portsOf(node).push({
          port: m.port,
          channel: m.channel,
          interfaceLabel: m.label,
          physicalAlias: edaPhysicalAlias(m.label) ?? undefined,
          kind,
          side: 'bottom',
          remote: a.label,
          remotePort: m.remotePort,
          desc: m.desc,
          cableId: sid,
          lldp: m.lldp,
          state: m.state,
        });
        rfEdges.push({
          id: sid,
          source: node,
          target: epId,
          type: 'cable',
          sourceHandle: compact ? compactSwitchHandle('bottom') : portHandle(m.port, m.channel),
          targetHandle: 'in',
          data: { kind, a: shortPortLabel(m.label), b: m.remotePort || a.label, lldp: m.lldp, state: m.state, fast: compact } satisfies CableEdgeData,
        });
        link(sid, node, epId, [`${node}:${m.port}${m.channel ? `_${m.channel}` : ''}`]);
      }
    }
  }

  return endpoints;
}
