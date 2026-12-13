// Which Bots layout this device shows. The new layout is the default (owner decision 2026-12-09); a
// person can go back to the previous one in Bots settings > Advanced, saved on this device only.
// `/dots?ui=current` shows the previous layout for this app session without saving anything, and
// `/dots?ui=next` goes back.
//
// The choice lives under its own key (`amble-bots-ui-v1`), never in the `amble-dots-v1` document,
// so older releases read their data exactly as before.
import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_UI, readUi, writeUi } from "../seams/storage";

export type BotsLayout = "current" | "next";

interface SwitchState {
  /** What this device saved. */
  device: BotsLayout;
  /** What a `/dots?ui=` link chose for this app session, over the device's choice. */
  session: BotsLayout | null;
  loaded: boolean;
}

const INITIAL: SwitchState = { device: DEFAULT_UI.layout, session: null, loaded: false };

let state: SwitchState = INITIAL;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<SwitchState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): SwitchState {
  return state;
}

/**
 * Reads this device's choice once per app session. An unreadable or missing choice is the default
 * layout.
 */
export function loadBotsLayout(): Promise<void> {
  loading ??= readUi().then(
    (ui) => set({ device: ui.layout, loaded: true }),
    () => set({ loaded: true }),
  );
  return loading;
}

/** The layout this app session would open, for work done before the Bots route mounts. */
export function preferredBotsLayout(): BotsLayout {
  return chosenLayout(state);
}

/** The layout a `ui` link parameter names, or null when it names none. */
export function layoutOfParam(value: unknown): BotsLayout | null {
  return value === "next" || value === "current" ? value : null;
}

/** The layout in effect: a link's choice for this session, else the device's. */
export function chosenLayout(current: SwitchState, param?: unknown): BotsLayout {
  return layoutOfParam(param) ?? current.session ?? current.device;
}

/**
 * The layout the Bots route shows. `param` is the route's `ui` parameter; once seen, it holds for
 * the rest of the app session even after the link's parameters change.
 */
export function useChosenBotsLayout(param?: unknown): BotsLayout {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    const fromLink = layoutOfParam(param);
    if (fromLink && fromLink !== state.session) set({ session: fromLink });
  }, [param]);
  return chosenLayout(current, param);
}

/** Bots settings' row: whether the preview is on, and whether this device's choice is still loading. */
export function useBotsLayoutPreference(): { on: boolean; loaded: boolean } {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    void loadBotsLayout();
  }, []);
  return { on: chosenLayout(current) === "next", loaded: current.loaded };
}

/**
 * Saves this device's choice and shows it now, replacing a link's choice for this session. A save
 * that fails changes nothing and rejects, so the row can say so.
 */
export async function setDeviceBotsLayout(layout: BotsLayout): Promise<void> {
  await writeUi({ version: 1, layout });
  set({ device: layout, session: null, loaded: true });
}

/** Goes back to the current layout for this app session, without changing the saved choice. */
export function leavePreviewForSession(): void {
  set({ session: "current" });
}

/** For tests: forget everything read or chosen. */
export function resetBotsLayoutForTests(): void {
  loading = null;
  set(INITIAL);
}
