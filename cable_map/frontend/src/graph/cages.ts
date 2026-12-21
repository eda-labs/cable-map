import { groupState } from '../domain/topology/linkState';
import { worseLldp } from './constants';
import type { PortInfo } from './types';

// One port standing for a whole cage: its state and LLDP result cover every cabled channel.
export function cageInfo(channels: PortInfo[]): PortInfo {
  if (channels.length === 1) return channels[0];
  return {
    ...channels[0],
    state: groupState(channels.map((c) => c.state ?? 'unknown')),
    lldp: channels.map((c) => c.lldp ?? 'none').reduce(worseLldp),
  };
}

export function occupiedCages(ports: PortInfo[]): PortInfo[] {
  const byCage = new Map<string, PortInfo[]>();
  for (const p of ports) (byCage.get(p.port) ?? byCage.set(p.port, []).get(p.port)!).push(p);
  return [...byCage.values()].map(cageInfo);
}
