// The shared screens' navigation stack and the `router` object they call. The new Bots frame reads
// the stack to draw the current screen and keeps the address bar on its `/dots` link; nothing here
// touches today's Bots navigation.
import { useSyncExternalStore } from "react";
import { locationOfHref, type Href, type SharedLocation } from "./locations";

interface NavigationState {
  stack: readonly SharedLocation[];
}

const ROOT: SharedLocation = { view: "bots", params: {} };

let state: NavigationState = { stack: [ROOT] };
const listeners = new Set<() => void>();
const refusals = new Set<(href: Href) => void>();

function set(stack: readonly SharedLocation[]) {
  state = { stack: stack.length ? stack : [ROOT] };
  for (const listener of listeners) listener();
}

/** The stack, for the frame and for tests. */
export const sharedNavigation = {
  getState: (): NavigationState => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Start over at `location` (a deep link, or the frame opening). */
  reset(location: SharedLocation = ROOT) {
    set([location]);
  },
  /** Hear about a route Amble does not offer, so the frame can say so or open its own place. */
  onRefused(listener: (href: Href) => void) {
    refusals.add(listener);
    return () => refusals.delete(listener);
  },
};

export function useSharedNavigation(): NavigationState {
  return useSyncExternalStore(sharedNavigation.subscribe, sharedNavigation.getState);
}

function resolve(href: Href): SharedLocation | null {
  const location = locationOfHref(href);
  if (!location) for (const listener of refusals) listener(href);
  return location;
}

function same(a: SharedLocation, b: SharedLocation): boolean {
  const keys = Object.keys(a.params);
  return (
    a.view === b.view &&
    keys.length === Object.keys(b.params).length &&
    keys.every((key) => a.params[key] === b.params[key])
  );
}

/** The router shared screens call: push, replace, back and dismiss over the shared stack. */
export const router = {
  push(href: Href) {
    const location = resolve(href);
    if (location) set([...state.stack, location]);
  },
  /** Go to `href`: back to it when it is already on the stack, else push it. */
  navigate(href: Href) {
    const location = resolve(href);
    if (!location) return;
    const index = state.stack.findIndex((entry) => same(entry, location));
    set(index >= 0 ? state.stack.slice(0, index + 1) : [...state.stack, location]);
  },
  replace(href: Href) {
    const location = resolve(href);
    if (location) set([...state.stack.slice(0, -1), location]);
  },
  back() {
    set(state.stack.slice(0, -1));
  },
  canGoBack(): boolean {
    return state.stack.length > 1;
  },
  dismiss(count = 1) {
    set(state.stack.slice(0, Math.max(1, state.stack.length - count)));
  },
  dismissAll() {
    set(state.stack.slice(0, 1));
  },
  dismissTo(href: Href) {
    router.navigate(href);
  },
  canDismiss(): boolean {
    return state.stack.length > 1;
  },
  setParams(params: Record<string, string | undefined>) {
    const top = state.stack.at(-1)!;
    const next: Record<string, string> = { ...top.params };
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    set([...state.stack.slice(0, -1), { view: top.view, params: next }]);
  },
};
