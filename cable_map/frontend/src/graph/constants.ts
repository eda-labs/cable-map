import type { LldpStatus } from '../domain/topology/contract';
import type { LinkState } from '../domain/topology/linkState';
import type { CableKind } from './types';

// Tier: smaller = closer to the fabric core (drawn higher up). The backend computes
// node.tier from the cluster's TopologyGrouping; the role map mirrors EDA's bootstrap
// "role" grouping as a fallback for data that predates the tier field (dev fixtures).
const ROLE_TIER: Record<string, number> = { backbone: 1, superspine: 2, spine: 3, borderleaf: 4, leaf: 4 };
export const tierOf = (n: { tier?: number; role?: string }): number => n.tier ?? ROLE_TIER[n.role ?? ''] ?? 4;

export const LARGE_TOPOLOGY_NODE_THRESHOLD = 300;
export const LARGE_TOPOLOGY_ROW_THRESHOLD = 5000;

export const EP_W = 112;
export const EP_H = 22;
export const EP_VGAP = 6;
export const EP_HGAP = 10;
export const EP_COLS = 2;

export const SPINE_Y = 0;
export const LEAF_Y = 320;
export const EP_TOP_GAP = 34;

// edge = plain server cable, lag = local port-channel (all members one box),
// mlag = multihomed/ESI bond (members span two leaves), isl = fabric uplink.
export const CABLE_COLOR: Record<CableKind, string> = {
  isl: 'var(--eda-blue-400)', edge: 'var(--eda-teal-500)', lag: 'var(--eda-yellow-500)', mlag: 'var(--eda-purple-400)',
};

export const CABLE_LABEL: Record<CableKind, string> = { isl: 'InterSwitch', edge: 'Edge', lag: 'Local LAG', mlag: 'Multihome LAG' };

// The "Live state" overlay colours by status in place of cable kind: a down or degraded link shows
// that state, any other its LLDP result.
export type OverlayStatus = LldpStatus | 'degraded' | 'down';
export const overlayStatus = (lldp?: LldpStatus, state?: LinkState): OverlayStatus =>
  state === 'down' || state === 'degraded' ? state : lldp ?? 'none';
export const OVERLAY_COLOR: Record<OverlayStatus, string> = {
  ok: 'var(--eda-green-500)', present: 'var(--eda-orange-500)', mismatch: 'var(--eda-red-500)', none: 'var(--eda-gray-600)',
  degraded: 'var(--eda-orange-500)', down: 'var(--eda-red-500)',
};
export const OVERLAY_LABEL: Record<OverlayStatus, string> = {
  ok: 'LLDP Match', present: 'LLDP Present', mismatch: 'LLDP Mismatch', none: 'Unknown', degraded: 'Degraded', down: 'Down',
};
// Dashes mark a link-state problem, telling it from the LLDP result of the same colour.
export const overlayDashed = (status: OverlayStatus): boolean => status === 'down' || status === 'degraded';
export const linkColor = (kind: CableKind, overlayOn: boolean, lldp?: LldpStatus, state?: LinkState): string =>
  overlayOn ? OVERLAY_COLOR[overlayStatus(lldp, state)] : CABLE_COLOR[kind];
export const linkDashed = (overlayOn: boolean, lldp?: LldpStatus, state?: LinkState): boolean =>
  overlayOn && overlayDashed(overlayStatus(lldp, state));
// dash and gap length, in canvas units
export const CABLE_DASH_ON = 3, CABLE_DASH_OFF = 4;

const LLDP_RANK: Record<LldpStatus, number> = { ok: 0, present: 1, none: 2, mismatch: 3 };
// one cable seen from both ends: a mismatch at either end wins, else the better end counts.
export const cableLldp = (a: LldpStatus, b: LldpStatus): LldpStatus =>
  a === 'mismatch' || b === 'mismatch' ? 'mismatch' : LLDP_RANK[a] <= LLDP_RANK[b] ? a : b;
// a bundle/bond takes its worst member status — a mismatch anywhere wins.
export const worseLldp = (a: LldpStatus, b: LldpStatus): LldpStatus => (LLDP_RANK[a] >= LLDP_RANK[b] ? a : b);
