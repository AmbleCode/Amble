// Keeps one joined chat connected, current and honest about how it ended. No React here.
// The state follows bendavid/paseo-collab bc58ca1bdd (guest/session.ts; MIT License,
// Copyright (c) 2026 Josh Bendavid), modified for Amble: reconnecting, saved links and expiry.
import {
  parseWorkspaceShareLink,
  type WorkspaceShareAgentStatus,
  type WorkspaceShareHostFrame,
} from "@getpaseo/protocol/workspace-share";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { applyItem } from "@getpaseo/protocol/workspace-share-timeline";
import {
  isFinalShareCode,
  openGuestSession,
  type GuestPorts,
  type GuestSession,
} from "./guest-client";
import { shareErrorCode } from "./model";
import type { SavedChats, SavedSharedChat } from "./saved-chats";

/** Opens the link once to check it works, then keeps it on this device. */
export async function joinSharedChat(
  ports: GuestPorts,
  chats: SavedChats,
  text: string,
  name?: string,
): Promise<SavedSharedChat> {
  const link = parseWorkspaceShareLink(text);
  await chats.assertWritable();
  const access = {
    shareId: link.shareId,
    secret: link.secret,
    ...(link.relay ? { relay: link.relay } : {}),
    ...(link.lan ? { lan: link.lan } : {}),
    ...(name?.trim() ? { name: name.trim() } : {}),
  };
  const session = await openGuestSession(ports, access);
  session.close();
  const { workspaceLabel, title, expiresAt, computerName } = session.welcome;
  const saved: SavedSharedChat = {
    ...access,
    workspaceLabel,
    title,
    ...(computerName ? { computerName } : {}),
    expiresAt,
  };
  await chats.save(saved);
  return saved;
}

export interface GuestChatState {
  phase: "connecting" | "ready" | "offline" | "ended" | "expired";
  status: WorkspaceShareAgentStatus;
  expiresAt: number;
  title: string;
  workspaceLabel: string;
  /** The computer's display name; null when the computer is older and does not name itself. */
  computerName: string | null;
  items: GuestItem[];
  /** Everyone connected through the link. */
  people: string[];
  /** The name this guest appears as. */
  name: string;
  /** The last problem with sending or connecting, as a diagnostic code. */
  problem: string | null;
  sending: boolean;
  /** The link lets this guest read only. Hosts that predate view-only never say so. */
  viewOnly: boolean;
}

const FULL = "WORKSPACE_SHARE_GUESTS_FULL";
const RETRY_MS = [1000, 2000, 5000, 10_000, 30_000];

/** What a message from the computer changes. */
function changes(state: GuestChatState, frame: WorkspaceShareHostFrame): Partial<GuestChatState> {
  switch (frame.type) {
    case "amble.workspace-share.welcome": {
      const { status, expiresAt, title, workspaceLabel, guestName, computerName } = frame;
      return {
        viewOnly: frame.mode === "view",
        phase: "ready",
        status,
        expiresAt,
        title,
        workspaceLabel,
        computerName: computerName ?? state.computerName,
        name: guestName,
        problem: null,
      };
    }
    case "amble.workspace-share.renamed":
      return { name: frame.guestName };
    case "amble.workspace-share.participants":
      return { people: frame.names };
    case "amble.workspace-share.snapshot":
      return { items: frame.items };
    case "amble.workspace-share.snapshot_more":
      return { items: [...state.items, ...frame.items] };
    case "amble.workspace-share.item":
      return { items: applyItem(state.items, frame.item) };
    case "amble.workspace-share.status":
      return { status: frame.status, expiresAt: frame.expiresAt };
    default:
      return {};
  }
}

export function createGuestChat(
  ports: GuestPorts,
  chats: SavedChats,
  joined: SavedSharedChat,
  publish: (state: GuestChatState) => void,
) {
  let saved = joined;
  let state: GuestChatState = {
    phase: saved.ended ?? "connecting",
    status: "unavailable",
    expiresAt: saved.expiresAt,
    title: saved.title,
    workspaceLabel: saved.workspaceLabel,
    computerName: saved.computerName ?? null,
    items: [],
    people: [],
    name: saved.name ?? "",
    problem: null,
    sending: false,
    viewOnly: false,
  };
  let session: GuestSession | null = null;
  let stopped = false;
  let attempts = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  /** Counts connections, so a late message from an earlier one changes nothing. */
  let connection = 0;
  /** The name the guest asked for, used again when reconnecting. */
  let wanted = saved.name;

  const set = (patch: Partial<GuestChatState>) => {
    if (stopped) return;
    state = { ...state, ...patch };
    publish(state);
  };
  const over = () => state.phase === "ended" || state.phase === "expired";
  const remember = (patch: Partial<SavedSharedChat>) =>
    void chats.update(saved.shareId, patch).catch(() => undefined);

  function end(code: string) {
    const ended = code === "WORKSPACE_SHARE_EXPIRED" ? "expired" : "ended";
    connection += 1;
    clearTimeout(retry);
    session?.close();
    session = null;
    // What was read is cleared with the access that showed it.
    set({ phase: ended, items: [], people: [], status: "unavailable", sending: false });
    // The link is over, so its secret is of no use and is not kept.
    saved = { ...saved, secret: "" };
    remember({ ended, secret: "" });
  }

  function lost(code?: string) {
    connection += 1;
    session = null;
    if (stopped || over()) return;
    if (code && isFinalShareCode(code)) return end(code);
    set({ phase: "offline", people: [], sending: false, problem: code === FULL ? code : null });
    clearTimeout(retry);
    retry = setTimeout(() => void connect(), RETRY_MS[Math.min(attempts++, RETRY_MS.length - 1)]);
  }

  function receive(frame: WorkspaceShareHostFrame) {
    const before = state.expiresAt;
    set(changes(state, frame));
    if (frame.type === "amble.workspace-share.welcome") {
      const { expiresAt, title, workspaceLabel, computerName } = frame;
      remember({
        expiresAt,
        title,
        workspaceLabel,
        ...(computerName ? { computerName } : {}),
      });
    }
    if (frame.type === "amble.workspace-share.renamed") {
      wanted = frame.guestName;
      remember({ name: frame.guestName });
    }
    // The saved link is written only when its end time moves, not on every change of status.
    if (frame.type === "amble.workspace-share.status" && frame.expiresAt !== before)
      remember({ expiresAt: frame.expiresAt });
  }

  async function connect() {
    if (stopped || over()) return;
    const mine = ++connection;
    try {
      const { shareId, secret, relay, lan } = saved;
      const opened = await openGuestSession(
        ports,
        { shareId, secret, relay, lan, ...(wanted ? { name: wanted } : {}) },
        {
          frame: (frame) => {
            if (mine === connection) receive(frame);
          },
          closed: (code) => {
            if (mine === connection) lost(code);
          },
        },
      );
      if (stopped || mine !== connection) {
        opened.close();
        return;
      }
      session = opened;
      attempts = 0;
    } catch (error) {
      if (mine === connection) lost(shareErrorCode(error));
    }
  }

  publish(state);
  void connect();

  return {
    async send(text: string): Promise<boolean> {
      // The app does not even try: a view-only link has no way to send (the computer refuses too).
      if (!session || state.sending || over() || state.viewOnly) return false;
      set({ sending: true, problem: null });
      try {
        await session.send(text);
        set({ sending: false });
        return true;
      } catch (error) {
        const code = shareErrorCode(error);
        if (isFinalShareCode(code)) end(code);
        else set({ sending: false, problem: code });
        return false;
      }
    },
    rename(name: string) {
      session?.rename(name);
    },
    stop() {
      stopped = true;
      clearTimeout(retry);
      session?.close();
      session = null;
    },
  };
}
