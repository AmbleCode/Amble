// The global Bots look, kept on the computer (ADR-0175, rewritten by the owner decision of
// 2026-11-25). Presentation only: it follows the host the way workspaces do, so every device
// paired with that computer sees the same look. Per-Bot look is unchanged: it stays in
// `Dot.mascot`.
//
// Rules this file owns:
// - A saved id is kept exactly as saved. Readers (`rawBotLook`) never rewrite it; the only writers
//   are an explicit "choose a look" action and the one-time seed below. An id this build cannot
//   draw is read as the default by `readBotLook` and stays as saved.
// - Only the ids in SELECTABLE_BOT_LOOK_IDS can be chosen. `face` and `mascot-static` stay reserved.
// - Values are per host. A late answer for one computer can never become another computer's look.
// - A choice already on this device (including the account cache of the pre-2026-11-25 build)
//   seeds a host that has none, once. It never overwrites a host's saved choice.
import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { z } from "zod";
import { SONG_BOT_LOOK_MAX_LENGTH } from "@getpaseo/protocol/song-bots";

export const BOT_LOOK_STORAGE_KEY = "amble-bot-look-v1";

/** The looks a person can pick in v1. `face` and `mascot-static` are reserved spellings, not choices. */
export const SELECTABLE_BOT_LOOK_IDS = ["pet", "orb"] as const;
export type SelectableBotLookId = (typeof SELECTABLE_BOT_LOOK_IDS)[number];

export function isSelectableBotLook(id: unknown): id is SelectableBotLookId {
  return typeof id === "string" && (SELECTABLE_BOT_LOOK_IDS as readonly string[]).includes(id);
}

/** Raw ids as saved: any non-empty string within the wire bound, known to this build or not. */
const rawId = z.string().min(1).max(SONG_BOT_LOOK_MAX_LENGTH);
const idKey = z.string().min(1).max(200);
const rawById = z.record(idKey, rawId);
const seededById = z.record(idKey, z.literal(true));

interface LookState {
  /** A choice made with no computer in view. Seeds a host that has none and is the fallback look. */
  deviceLook: string | null;
  /** Last value read back from each computer, raw. */
  byHost: Record<string, string>;
  /** Chosen on this device for a computer but not yet accepted by it. */
  pendingByHost: Record<string, string>;
  /** Computers already seeded from the device choice. Seeding happens once, never again. */
  seededByHost: Record<string, true>;
  /** The last computer the Bots surface showed, so the roster keeps its look with no Bot open. */
  lastHost: string | null;
  chooseLook(id: SelectableBotLookId, host: string | null): void;
  acceptHostValue(host: string, raw: string | null): void;
  markSeeded(host: string): void;
  clearPending(host: string, only: string): void;
  setLastHost(host: string | null): void;
}

export const useBotLookStore = create<LookState>()(
  persist(
    (set, get) => ({
      deviceLook: null,
      byHost: {},
      pendingByHost: {},
      seededByHost: {},
      lastHost: null,
      chooseLook: (id, host) => {
        if (!isSelectableBotLook(id)) return;
        if (!host) {
          set({ deviceLook: id });
          return;
        }
        set((state) => ({
          byHost: { ...state.byHost, [host]: id },
          pendingByHost: { ...state.pendingByHost, [host]: id },
        }));
      },
      // The computer's value replaces the cache unless this device has a newer choice waiting.
      // A null answer (no look, or a file this host could not read) never erases the cache: an
      // unreadable file must not make a working look disappear.
      acceptHostValue: (host, raw) =>
        set((state) => {
          if (raw === null || state.pendingByHost[host] !== undefined) return state;
          if (state.byHost[host] === raw) return state;
          return { byHost: { ...state.byHost, [host]: raw } };
        }),
      markSeeded: (host) => {
        if (get().seededByHost[host]) return;
        set((state) => ({ seededByHost: { ...state.seededByHost, [host]: true } }));
      },
      // Only clears the choice that was sent: a newer choice made meanwhile stays pending.
      clearPending: (host, only) =>
        set((state) => {
          if (state.pendingByHost[host] !== only) return state;
          const pendingByHost = { ...state.pendingByHost };
          delete pendingByHost[host];
          return { pendingByHost };
        }),
      setLastHost: (host) => set((state) => (state.lastHost === host ? state : { lastHost: host })),
    }),
    {
      name: BOT_LOOK_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ deviceLook, byHost, pendingByHost, seededByHost, lastHost }) => ({
        deviceLook,
        byHost,
        pendingByHost,
        seededByHost,
        lastHost,
      }),
      // A damaged field is ignored on its own. Nothing here prunes a well-formed unknown id.
      // The pre-2026-11-25 shape (`byAccount`, `lastUserId`) is read once: that choice becomes the
      // device choice, so a computer with no look is seeded from it.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Record<string, unknown>;
        const map = (value: unknown) => {
          const parsed = rawById.safeParse(value);
          return parsed.success ? parsed.data : {};
        };
        const legacyAccounts = map(saved.byAccount);
        const legacyPending = map(saved.pendingByAccount);
        const legacyLast = idKey.safeParse(saved.lastUserId);
        const legacyChoice = legacyLast.success
          ? (legacyPending[legacyLast.data] ?? legacyAccounts[legacyLast.data])
          : undefined;
        const device = rawId.safeParse(saved.deviceLook);
        const byHost = rawById.safeParse(saved.byHost);
        const pending = rawById.safeParse(saved.pendingByHost);
        const seeded = seededById.safeParse(saved.seededByHost);
        const last = idKey.safeParse(saved.lastHost);
        return {
          ...current,
          deviceLook: device.success ? device.data : (legacyChoice ?? null),
          byHost: byHost.success ? byHost.data : {},
          pendingByHost: pending.success ? pending.data : {},
          seededByHost: seeded.success ? seeded.data : {},
          lastHost: last.success ? last.data : null,
        };
      },
    },
  ),
);

/**
 * The look as saved for one computer, or null. Before that computer has answered, the device
 * choice draws (first paint and an older host that keeps no look), and it is what a host with no
 * saved look is seeded from.
 */
export function rawBotLook(
  state: Pick<LookState, "byHost" | "deviceLook">,
  host: string | null,
): string | null {
  if (!host) return state.deviceLook;
  return state.byHost[host] ?? state.deviceLook;
}

/** The only writer: an explicit choice, on a computer or (with none in view) this device. */
export function chooseBotLook(id: SelectableBotLookId, host: string | null): void {
  useBotLookStore.getState().chooseLook(id, host);
}

export function useRawBotLook(host: string | null): string | null {
  return useBotLookStore((state) => rawBotLook(state, host));
}
