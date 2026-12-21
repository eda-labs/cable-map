import type { Edge as RFEdge, Node as RFNode } from '@xyflow/react';
import type { LldpStatus } from '../domain/topology/contract';
import type { LinkState } from '../domain/topology/linkState';
import type { CableEdgeData, CableKind, EndpointData, PortInfo, SwitchData } from './types';

// `state` and `lldp` are set for a switch end only; nothing reports them for a server.
export type LinkEnd = { node: string; port: string; state?: LinkState; lldp?: LldpStatus; desc?: string };
export type LinkDetails = {
  kind: CableKind;
  lag?: string;      // the bond a server cable belongs to
  state: LinkState;
  members: Array<[LinkEnd, LinkEnd]>; // one pair per physical cable
};

const switchEnd = (node: string, info: PortInfo): LinkEnd => ({
  node, port: info.interfaceLabel ?? info.port, state: info.state, lldp: info.lldp, desc: info.desc || undefined,
});

export function linkDetails(id: string, nodes: RFNode[], edges: RFEdge[]): LinkDetails | null {
  const edge = edges.find((e) => e.id === id);
  if (!edge) return null;
  const source = nodes.find((n) => n.id === edge.source);
  const target = nodes.find((n) => n.id === edge.target);
  if (source?.type !== 'switch') return null;
  const landed = (node?: RFNode) => (node?.type === 'switch' ? (node.data as SwitchData).ports.filter((p) => p.cableId === id) : []);
  const far = landed(target);
  const endpoint = target?.type === 'endpoint' ? (target.data as EndpointData) : undefined;
  const bonded = !!endpoint && endpoint.kind !== 'edge';
  const members = landed(source).map((info): [LinkEnd, LinkEnd] => {
    const peer = far.find((p) => p.interfaceLabel === info.remotePort) ?? (far.length === 1 ? far[0] : undefined);
    if (peer && target) return [switchEnd(source.id, info), switchEnd(target.id, peer)];
    // a plain server chip is named for the server, a bond's chip for the bond
    return [switchEnd(source.id, info), { node: (!bonded && endpoint?.full) || info.remote, port: info.remotePort }];
  });
  if (!members.length) return null;
  const data = edge.data as CableEdgeData | undefined;
  return { kind: data?.kind ?? 'isl', lag: bonded ? endpoint?.full : undefined, state: data?.state ?? 'unknown', members };
}
