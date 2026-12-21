// Builds the React Flow graph (positioned nodes + edges) and the trace adjacency straight from the
// topology tables — which carry the full per-port truth, including the edge/server interfaces.
import type { Edge as RFEdge } from '@xyflow/react';
import { breakoutChannel, cageKey, edaPhysicalAlias, shortPortLabel } from '../domain/ports/interfaceNames';
import { srosPortModel } from '../domain/ports/srosPorts';
import type { LagInfo, Topology } from '../domain/topology/contract';
import { nodeLabelPairs } from '../domain/topology/labels';
import { linkStateOf, worseState } from '../domain/topology/linkState';
import { stencilFor, componentsOf } from '../stencil';
import { slottedOf } from '../domain/ports/frontPanelMeta';
import { emptyAdjacency, linkAdjacency } from './adjacency';
import { LARGE_TOPOLOGY_NODE_THRESHOLD, LARGE_TOPOLOGY_ROW_THRESHOLD, cableLldp, tierOf } from './constants';
import {
  addCompactEndpointPort, addEndpointMember, addIslBundleMember, canonicalIslCableId,
  realizeEndpointGroups, realizeIslBundles, type EndpointGroups, type IslBundles,
} from './endpointGrouping';
import {
  compactSwitchHandle, portHandle,
} from './geometry';
import { layoutGraph } from './layout';
import {
  type BuildGraphOptions, type BuiltGraph, type CableEdgeData, type PortInfo,
} from './types';

export function isLargeTopology(topo: Topology): boolean {
  const rows = topo.nodes.reduce((sum, node) => sum + (node.table?.length ?? 0), 0);
  return topo.nodes.length >= LARGE_TOPOLOGY_NODE_THRESHOLD || rows >= LARGE_TOPOLOGY_ROW_THRESHOLD;
}

export function buildGraph(topo: Topology, options: BuildGraphOptions = {}): BuiltGraph {
  const compact = options.compact ?? isLargeTopology(topo);
  const tiered = options.tiered ?? compact;
  const byName = new Map(topo.nodes.map((n) => [n.name, n]));
  const role = (name: string) => byName.get(name)?.role ?? 'leaf';
  const tierByName = new Map(topo.nodes.map((n) => [n.name, tierOf(n)]));
  const tier = (name: string) => tierByName.get(name) ?? 4;
  // the stencil each node renders (its platform, or card-derived for modular SROS chassis); drives all
  // sizing + FP_META lookups, while node.platform stays the displayed model name.
  const stencilByName = new Map(topo.nodes.map((n) => [n.name, stencilFor(n.platform, componentsOf(n.raw))]));
  const stencilOf = (name: string) => stencilByName.get(name) ?? '';
  const portModels = new Map(topo.nodes.map((n) => [n.name, srosPortModel(n, stencilOf(n.name))]));
  const lagOf = (name?: string): LagInfo | undefined => (name ? topo.lags[name] : undefined);
  const sideBetween = (node: string, remote: string): 'top' | 'bottom' =>
    tier(remote) <= tier(node) ? 'top' : 'bottom';
  const switchHandle = (node: string, remote: string, target = false) =>
    compact ? compactSwitchHandle(sideBetween(node, remote), target) : null;

  const adjacency = emptyAdjacency();
  const { search, nodeLabels } = adjacency;
  const link = (id: string, a: string, b: string, ports: string[]) => {
    linkAdjacency(adjacency, id, a, b, ports);
  };

  const rfEdges: RFEdge[] = [];
  // cable id -> edge data, so the mirrored far-end row folds into the cable the first row drew
  const islCables = new Map<string, CableEdgeData>();
  const switchPorts = new Map<string, PortInfo[]>();
  const portsOf = (node: string) => switchPorts.get(node) ?? switchPorts.set(node, []).get(node)!;
  const haystacks = new Map<string, string[]>();
  const hay = (node: string) =>
    haystacks.get(node) ??
    haystacks.set(node, [byName.get(node)?.name ?? node, byName.get(node)?.platform ?? '', role(node)]).get(node)!;

  // ISL port-channels collapse their parallel members into one drawn cable (×N); plain
  // ISLs stay one-cable-per-link. Bundles accumulate across the mirrored far-side rows.
  const islBundles: IslBundles = new Map();

  // Edge endpoints are grouped globally only when the backend marked them with a LAG resource.
  // Plain edge links stay per physical port, even when multiple links share the same peer label.
  const endpointGroups: EndpointGroups = new Map();

  for (const sw of topo.nodes) {
    const stencil = stencilOf(sw.name);
    const slotted = slottedOf(stencil);
    for (const r of sw.table ?? []) {
      const p = cageKey(r.label, slotted, stencil);
      if (p == null) continue;
      const channel = breakoutChannel(r.label) ?? undefined;
      const physicalAlias = edaPhysicalAlias(r.label) ?? undefined;

      if (r.type === 'interSwitch' && r.remoteNode) {
        hay(sw.name).push(r.label, ...(physicalAlias ? [physicalAlias] : []));
        const remoteTier = tier(r.remoteNode);
        // uplinks leave the top; a same-tier peer link (leaf↔leaf MLAG ISL) also routes over
        // the top, into the open space above — routing it below would dive through the host band.
        const side: 'top' | 'bottom' = remoteTier <= tier(sw.name) ? 'top' : 'bottom';
        const remoteStencil = stencilOf(r.remoteNode);
        const rp = cageKey(r.remotePort, slottedOf(remoteStencil), remoteStencil) ?? p;
        const remoteChannel = breakoutChannel(r.remotePort) ?? undefined;
        // canonical per-cable id, stable across the mirrored far-side row
        const cableId = canonicalIslCableId(sw.name, r);
        const state = linkStateOf(r.operationalState);

        const bundleId = lagOf(r.lag)?.isl
          ? addIslBundleMember({ bundles: islBundles, node: sw.name, row: r, side, localPort: p, remotePort: rp, localChannel: channel, remoteChannel })
          : undefined;
        portsOf(sw.name).push({ port: p, channel, interfaceLabel: r.label, physicalAlias, kind: 'isl', side, remote: r.remoteNode, remotePort: r.remotePort, desc: r.desc, cableId: bundleId ?? cableId, lldp: r.lldpStatus, state });
        if (!bundleId) {
          const lldp = r.lldpStatus ?? 'none';
          const cable = islCables.get(cableId);
          if (cable) {
            cable.lldp = cableLldp(cable.lldp ?? 'none', lldp);
            cable.state = worseState(cable.state ?? 'unknown', state);
          } else {
            const child = tier(sw.name) >= tier(r.remoteNode) ? sw.name : r.remoteNode;
            const parent = child === sw.name ? r.remoteNode : sw.name;
            const childPort = child === sw.name ? p : rp;
            const parentPort = child === sw.name ? rp : p;
            const childChannel = child === sw.name ? channel : remoteChannel;
            const parentChannel = child === sw.name ? remoteChannel : channel;
            const data: CableEdgeData = {
              kind: 'isl',
              a: shortPortLabel(child === sw.name ? r.label : r.remotePort),
              b: shortPortLabel(child === sw.name ? r.remotePort : r.label),
              lldp,
              state,
              fast: compact,
            };
            islCables.set(cableId, data);
            rfEdges.push({
              id: cableId, source: child, target: parent, type: 'cable',
              sourceHandle: switchHandle(child, parent) ?? portHandle(childPort, childChannel),
              targetHandle: switchHandle(parent, child, true) ?? `${portHandle(parentPort, parentChannel)}t`,
              data,
            });
            link(cableId, child, parent, [`${child}:${childPort}${childChannel ? `_${childChannel}` : ''}`, `${parent}:${parentPort}${parentChannel ? `_${parentChannel}` : ''}`]);
          }
        }
      } else if (r.type === 'edge') {
        const name = r.remoteNode || r.peer || '';
        if (compact) {
          addCompactEndpointPort({ node: sw.name, row: r, port: p, remoteName: name, lag: lagOf(r.lag), ports: portsOf(sw.name) });
          hay(sw.name).push(r.label);
          continue;
        }

        addEndpointMember(endpointGroups, sw.name, r, p, name);
        hay(sw.name).push(r.label);
      }
    }
  }

  // realise endpoint chips + a stub cable per member port, all converging on the one chip
  const endpoints = realizeEndpointGroups({ groups: endpointGroups, compact, lagOf, portsOf, rfEdges, search, link });

  // emit one drawn cable per ISL bundle, labelled with its member count
  realizeIslBundles({ bundles: islBundles, fast: compact, switchHandle, rfEdges, link });

  // per-node label set ("key=value") for the label filter; also fold labels into the free-text haystack
  for (const n of topo.nodes) {
    const pairs = nodeLabelPairs(n);
    nodeLabels.set(n.name, new Set(pairs));
    search.set(n.name, [...(haystacks.get(n.name) ?? [n.name, n.platform, n.role]), ...pairs].join(' ').toLowerCase());
  }

  const rfNodes = layoutGraph({ topo, compact, tiered, endpoints, switchPorts, portModels, stencilOf });
  return { nodes: rfNodes, edges: rfEdges, adjacency };
}
