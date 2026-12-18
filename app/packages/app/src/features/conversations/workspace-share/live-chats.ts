// The shared chats this device has joined, kept connected while the app runs: what the sidebar's
// Shared group and the chat screen show, and what removes a chat once its share is over.
// Listing them under their own group and dropping them when they expire follows Nextcloud's
// "Shared with you" (AGPL-3.0); no code is copied. No React here.
import { createGuestChat, type GuestChatState } from "./guest-controller";
import type { GuestPorts } from "./guest-client";
import type { SavedChats, SavedSharedChat } from "./saved-chats";

/** How long a computer that still looks connected has to close an expired share itself. */
export const EXPIRY_GRACE_MS = 5 * 60_000;
const LONGEST_TIMER_MS = 2 ** 31 - 1;

export interface LiveChat {
  shareId: string;
  state: GuestChatState;
}

/** A share that ended, kept until the person has been told. */
export interface EndedChat {
  shareId: string;
  title: string;
  expired: boolean;
  /** The message typed and never sent, so that it is not lost with the chat. */
  draft: string;
}

export interface SharedChatsSnapshot {
  loaded: boolean;
  chats: readonly LiveChat[];
  ended: readonly EndedChat[];
}

interface Entry {
  controller: ReturnType<typeof createGuestChat> | null;
  state: GuestChatState | null;
  timer?: ReturnType<typeof setTimeout>;
}

export function createLiveChats(ports: GuestPorts, saved: SavedChats) {
  const entries = new Map<string, Entry>();
  // Drafts change on every key press, so they stay out of the snapshot.
  const drafts = new Map<string, string>();
  const listeners = new Set<() => void>();
  let ended: readonly EndedChat[] = [];
  let loaded = false;
  let starting: Promise<void> | null = null;
  let snapshot: SharedChatsSnapshot = { loaded, chats: [], ended };

  function changed() {
    const chats: LiveChat[] = [];
    for (const [shareId, { state }] of entries) if (state) chats.push({ shareId, state });
    snapshot = { loaded, chats, ended };
    for (const listener of listeners) listener();
  }

  function drop(shareId: string) {
    const entry = entries.get(shareId);
    if (!entry) return;
    clearTimeout(entry.timer);
    entries.delete(shareId);
    drafts.delete(shareId);
    entry.controller?.stop();
  }

  /** The share is over: the chat closes and the saved link is deleted. */
  function finish(shareId: string, state: GuestChatState, expired: boolean) {
    if (!entries.has(shareId)) return;
    const draft = drafts.get(shareId)?.trim() ?? "";
    drop(shareId);
    const notice = { shareId, title: state.title, expired, draft };
    ended = [...ended.filter((chat) => chat.shareId !== shareId), notice];
    void saved.remove(shareId).catch(() => undefined);
    changed();
  }

  /** Past its end time: an unreachable share is over, a connected one gets a moment to say so. */
  function due(shareId: string) {
    const state = entries.get(shareId)?.state;
    if (!state) return;
    const late = Date.now() - state.expiresAt;
    if (late < 0) return watch(shareId);
    // A first attempt is still under way; its answer may carry a later end.
    if (state.phase === "connecting") return;
    if (state.phase === "offline" || late >= EXPIRY_GRACE_MS) return finish(shareId, state, true);
    watch(shareId);
  }

  function watch(shareId: string) {
    const entry = entries.get(shareId);
    if (!entry?.state) return;
    clearTimeout(entry.timer);
    const left = entry.state.expiresAt - Date.now();
    const wait = left > 0 ? left : Math.max(0, left + EXPIRY_GRACE_MS);
    entry.timer = setTimeout(() => due(shareId), Math.min(wait, LONGEST_TIMER_MS));
  }

  function published(shareId: string, state: GuestChatState) {
    const entry = entries.get(shareId);
    if (!entry) return;
    const before = entry.state?.expiresAt;
    entry.state = state;
    if (state.phase === "ended" || state.phase === "expired") {
      return finish(shareId, state, state.phase === "expired");
    }
    // Offline past the end: the computer had its chance to say the share was renewed.
    if (state.phase === "offline" && state.expiresAt <= Date.now()) {
      return finish(shareId, state, true);
    }
    if (before !== state.expiresAt) watch(shareId);
    changed();
  }

  function open(chat: SavedSharedChat) {
    // Joining the same link again replaces the connection, not the message being typed.
    const draft = drafts.get(chat.shareId);
    drop(chat.shareId);
    if (draft) drafts.set(chat.shareId, draft);
    ended = ended.filter((done) => done.shareId !== chat.shareId);
    const entry: Entry = { controller: null, state: null };
    entries.set(chat.shareId, entry);
    const controller = createGuestChat(ports, saved, chat, (state) =>
      published(chat.shareId, state),
    );
    if (entries.get(chat.shareId) === entry) entry.controller = controller;
    else controller.stop();
  }

  async function load() {
    const chats = await saved.list().catch(() => []);
    for (const chat of chats) {
      // Ended while an older app kept the row: nothing left to connect to.
      if (chat.ended) await saved.remove(chat.shareId).catch(() => undefined);
      else if (!entries.has(chat.shareId)) open(chat);
    }
    loaded = true;
    changed();
  }

  return {
    /** Connects every saved chat, once per run of the app. */
    start(): Promise<void> {
      starting ??= load();
      return starting;
    },
    open,
    async leave(shareId: string) {
      drop(shareId);
      changed();
      await saved.remove(shareId);
    },
    async send(shareId: string, text: string): Promise<boolean> {
      return (await entries.get(shareId)?.controller?.send(text)) ?? false;
    },
    rename(shareId: string, name: string) {
      entries.get(shareId)?.controller?.rename(name);
    },
    draft: (shareId: string) => drafts.get(shareId) ?? "",
    setDraft(shareId: string, text: string) {
      if (entries.has(shareId)) drafts.set(shareId, text);
    },
    dismiss(shareId: string) {
      ended = ended.filter((chat) => chat.shareId !== shareId);
      changed();
    },
    snapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type LiveChats = ReturnType<typeof createLiveChats>;
