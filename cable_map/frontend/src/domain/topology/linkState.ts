import type { LldpStatus } from './contract';

// EDA's operational state, with anything else it reports ("N/A", nothing) folded to unknown.
export type LinkState = 'up' | 'degraded' | 'down' | 'unknown';

// MUI palette paths, for state written as text
export const LINK_STATE_COLOR: Record<LinkState, string> = {
  up: 'success.main', degraded: 'warning.main', down: 'error.main', unknown: 'text.secondary',
};
export const LLDP_TEXT_COLOR: Record<LldpStatus, string> = {
  ok: 'success.main', present: 'warning.main', mismatch: 'error.main', none: 'text.secondary',
};

export function linkStateOf(operationalState?: string): LinkState {
  const state = operationalState?.toLowerCase();
  return state === 'up' || state === 'degraded' || state === 'down' ? state : 'unknown';
}

const STATE_RANK: Record<LinkState, number> = { up: 0, unknown: 1, degraded: 2, down: 3 };
// a cable takes the worse of its two ends
export const worseState = (a: LinkState, b: LinkState): LinkState => (STATE_RANK[a] >= STATE_RANK[b] ? a : b);

// A bundle or bond with only some members down still carries traffic, so it is degraded, not down.
export function groupState(members: LinkState[]): LinkState {
  if (members.length && members.every((m) => m === 'down')) return 'down';
  if (members.some((m) => m === 'down' || m === 'degraded')) return 'degraded';
  return members.reduce(worseState, 'up');
}
