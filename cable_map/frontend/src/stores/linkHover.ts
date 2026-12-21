// The cable under the pointer, for the link popover. The pointer position changes every frame, so it
// is announced through onMove and does not re-render subscribers.
import { createExternalStore } from './createExternalStore';

const store = createExternalStore<string | null>(null);
const position = { x: 0, y: 0 }; // client coordinates
const moveListeners = new Set<() => void>();

export const linkHover = {
  set(id: string | null, x = 0, y = 0) {
    if (id && (position.x !== x || position.y !== y)) {
      position.x = x;
      position.y = y;
      for (const listener of moveListeners) listener();
    }
    if (id !== store.getSnapshot()) store.setSnapshot(id);
  },
  position: (): Readonly<{ x: number; y: number }> => position,
  onMove(listener: () => void) {
    moveListeners.add(listener);
    return () => { moveListeners.delete(listener); };
  },
};

export function useLinkHoverId(): string | null {
  return store.useStoreSnapshot(null);
}
