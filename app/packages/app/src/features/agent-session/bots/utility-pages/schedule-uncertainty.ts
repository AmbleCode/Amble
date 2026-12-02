/**
 * Schedules whose last change was sent but not confirmed. Shared by every place that shows a Bot's
 * schedules, so closing a page or opening the other one does not allow an unreviewed repeat. Held
 * in memory for this app session only.
 */
const entries = new Map<string, number>();
const listeners = new Set<() => void>();
let sequence = 0;
const notify = () => listeners.forEach((listener) => listener());

export const uncertainSchedules = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  has: (key: string): boolean => entries.has(key),
  /** Identifies the unknown request an inspection is about to review. */
  token: (key: string): number | undefined => entries.get(key),
  add(key: string): void {
    entries.set(key, ++sequence);
    notify();
  },
  /** Clears only the reviewed request; a newer unknown one stays blocked. */
  clear(key: string, token: number | undefined): void {
    if (token === undefined || entries.get(key) !== token) return;
    entries.delete(key);
    notify();
  },
};
