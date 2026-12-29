import { create } from "zustand";

/**
 * Plugin items that cannot be one icon: they draw several rows, a separator or a control of their
 * own beside a row. They keep full rows, so everything in them stays reachable. An item is known
 * once it has been drawn.
 */
export const useSidebarItemsNeedingRows = create<{
  keys: ReadonlySet<string>;
  add: (key: string) => void;
}>((set) => ({
  keys: new Set(),
  add: (key) =>
    set((state) => (state.keys.has(key) ? state : { keys: new Set([...state.keys, key]) })),
}));
