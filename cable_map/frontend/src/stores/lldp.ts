// Tiny external store for the "Live state" overlay toggle. When on, edges and ports recolour by
// link state and LLDP result (see overlayStatus) instead of by cable kind.
import { createExternalStore } from './createExternalStore';

const store = createExternalStore(false);

export const lldp = {
  toggle() { store.setSnapshot(!store.getSnapshot()); },
  get: store.getSnapshot,
};

export function useLldp(): boolean {
  return store.useStoreSnapshot(false);
}
