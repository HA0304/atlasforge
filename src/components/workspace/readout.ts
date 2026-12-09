import type { Viewport, Size, Vec2 } from '@/lib/geometry/transforms';

/**
 * Tiny external store for high-frequency map readouts (cursor position, camera).
 * Only subscribers (the status strip) re-render; the workspace tree never does.
 */
export interface ReadoutState {
  pointer: Vec2 | null;
  viewport: Viewport;
  size: Size;
}
export interface Readout {
  get(): ReadoutState;
  set(patch: Partial<ReadoutState>): void;
  subscribe(listener: () => void): () => void;
}
export function createReadout(): Readout {
  let state: ReadoutState = { pointer: null, viewport: { x: 0, y: 0, scale: 1 }, size: { width: 0, height: 0 } };
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      listeners.forEach(listener => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
