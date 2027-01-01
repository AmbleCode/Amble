// The one owner of shared chats (ADR-0357, ADR-0385). Every guest operation and every byte sent to
// a guest is authorized here against the stored share; nothing is cached on a connection.
// Joining, guest names, participants and snapshot replay follow bendavid/paseo-collab bc58ca1bdd
// (server/links.ts and server/guest-session.ts; MIT License, Copyright (c) 2026 Josh Bendavid),
// modified for Amble: shares are saved, expire, and are checked before anything is sent.
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { WorkspaceShareDiagnosticCode } from "@getpaseo/protocol/errors";
import {
  encodeWorkspaceShareLink,
  WORKSPACE_SHARE_DURATIONS_MS,
  WORKSPACE_SHARE_LINK_TTL_MS,
  WORKSPACE_SHARE_MAX_GUESTS,
  WORKSPACE_SHARE_MAX_PROMPT_CHARS,
  WORKSPACE_SHARE_MESSAGE_ID_PREFIX,
  workspaceShareLanProofMessage,
  type WorkspaceShareAgentStatus,
  type WorkspaceShareHostFrame,
  type WorkspaceShareMode,
  type WorkspaceShareLink,
  type WorkspaceShareSummary,
} from "@getpaseo/protocol/workspace-share";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { normalizeGuestName, uniqueGuestName } from "@getpaseo/protocol/workspace-share-names";
import { redactForArchive } from "../../safety/secret-redaction/index.js";
import { formatGuestPrompt } from "./collab/guest-envelope.js";
import { snapshotBatches } from "./collab/snapshot-batches.js";
import { CODES, WorkspaceShareError, workspaceShareCode } from "./error.js";
import { withMemberShares } from "./member-shares.js";
import type { ShareRecord, ShareStore } from "./store.js";

export interface SharedAgentView {
  agentId: string;
  title: string;
  workspaceId: string | null;
  archived: boolean;
  /** Reports to another agent, which would receive its replies. */
  hasParent: boolean;
  /** Owned by a Bot, Manager, service connection or another computer, or not provably not. */
  managed: boolean;
  busy: boolean;
  pendingPermissions: number;
  failed: boolean;
  /** The permission mode the chat runs in now, as people see it named. Null when it has none. */
  mode: string | null;
}

/** A place in a chat's history: its version (epoch) and a row's sequence number. */
export interface TimelinePosition {
  epoch: string;
  seq: number;
}

export interface SharedHistory {
  items: GuestItem[];
  /** The newest row covered. Null for an empty history: every live row is newer. */
  through: TimelinePosition | null;
}

export type TimelineUpdate =
  | { type: "item"; item: GuestItem; position?: TimelinePosition }
  /** The history guests hold is no longer valid. */
  | { type: "reset" };

export interface WorkspaceShareHost {
  /** Whether this computer holds a verified paid lease now. Sharing a chat needs one. */
  paid(): boolean;
  workspace(id: string): Promise<{ id: string; label: string; archived: boolean } | null>;
  /** Null when the chat was deleted or is private to the host. */
  agent(agentId: string): Promise<SharedAgentView | null>;
  /** The chat's whole history as guests see it, loading saved history if needed. */
  history(agentId: string): Promise<SharedHistory>;
  /** The computer's user-visible name for the welcome. Older host builds omit it. */
  computerName?(): string;
  /**
   * Sends a guest's message: starts a turn, or joins the one running. `admit` is called at the
   * last moment before delivery. `done` settles when the work holding the message is over.
   */
  send(
    agentId: string,
    prompt: string,
    clientMessageId: string,
    admit: () => Promise<void>,
  ): Promise<{ done: Promise<void>; steered: boolean }>;
  /** `steered`: the message joined a turn already running, which is then stopped with it. */
  stop(agentId: string, clientMessageId: string, steered: boolean): Promise<void>;
  /** Marks requests already waiting in a chat that has just been shared. */
  markPendingPermissions(agentId: string): void;
  /** Live history rows of the chats `wanted` names. */
  onTimeline(
    wanted: (agentId: string) => boolean,
    listener: (agentId: string, update: TimelineUpdate) => void,
  ): () => void;
  /** A chat changed, was archived or was deleted. */
  onAgentChange(listener: (agentId: string) => void): () => void;
  onWorkspaceChange(listener: () => void): () => void;
  /** A client saved labels on a chat; closing a chat tab is reported this way. */
  onChatLabels(listener: (agentId: string, labels: Record<string, string>) => void): () => void;
  routes(): Pick<WorkspaceShareLink, "relay" | "lan">;
}

/** One guest's connection, as the service sees it. */
export interface GuestPort {
  send(frame: WorkspaceShareHostFrame): void;
  closed(code: WorkspaceShareDiagnosticCode): void;
}

export interface GuestHandle {
  /** Sends the welcome and the history, then keeps the guest up to date. */
  start(): void;
  /** A view-only guest's `prompt` always refuses, and the door never offers it. */
  readonly mode: WorkspaceShareMode;
  prompt(text: string): Promise<void>;
  rename(name: string): void;
  leave(): void;
}

interface Guest {
  shareId: string;
  mode: WorkspaceShareMode;
  /** Unique among the share's connected guests. */
  name: string;
  port: GuestPort;
  /** Rows that arrived while the history was being read; null once the guest has it. */
  pending: TimelineUpdate[] | null;
  /** The newest row the last history sent covered. */
  through: TimelinePosition | null;
  loading: Promise<void>;
}

/** A guest's message whose work has not finished. */
interface Run {
  shareId: string;
  agentId: string;
  clientMessageId: string;
  steered: boolean;
}

const MAX_LIVE_SHARES = 16;
/** Shares made for teammates, counted apart from the Owner's links. */
const MAX_MEMBER_SHARES = 64;
/** Wrong secrets before a link shuts itself down. */
const MAX_FAILED_JOINS = 20;
const MAX_FAILURES_PER_MINUTE = 30;
const MAX_PROMPTS_PER_MINUTE = 10;
/** Successful joins of one link; each one sends the whole history again. */
const MAX_JOINS_PER_MINUTE = 30;
const KEEP_ENDED_MS = 30 * 24 * 60 * 60 * 1000;
const SWEEP_MS = 15_000;
const NOTICE_MS = 750;
/** The label with which every updated client records that a chat tab was closed or reopened. */
const VISIBILITY_LABEL = "amble.chat.visibility";

function closesChat(labels: Record<string, string>): boolean {
  const raw = labels[VISIBILITY_LABEL];
  if (!raw) return false;
  try {
    return (JSON.parse(raw) as { visible?: unknown } | null)?.visible === false;
  } catch {
    return false;
  }
}

/** The longest and shortest a link can last; a request outside it is clamped, never refused. */
const MIN_DURATION_MS = WORKSPACE_SHARE_DURATIONS_MS[0];
const MAX_DURATION_MS = WORKSPACE_SHARE_LINK_TTL_MS;

export function clampShareDuration(requested: number | undefined): number {
  if (requested === undefined || !Number.isFinite(requested)) return MAX_DURATION_MS;
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(requested)));
}

/** Records and requests that do not say are links that can send, as before view-only existed. */
export const modeOf = (share: { mode?: WorkspaceShareMode }): WorkspaceShareMode =>
  share.mode ?? "send";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

function sameDigest(expected: string, value: string): boolean {
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(digest(value), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function alreadyCovered(through: TimelinePosition | null, position?: TimelinePosition): boolean {
  if (!through || !position) return false;
  return position.epoch === through.epoch && position.seq <= through.seq;
}

export interface WorkspaceShareServiceOptions {
  store: ShareStore;
  host: WorkspaceShareHost;
  logger: { warn(fields: object, message: string): void };
  now?: () => number;
}

export type WorkspaceShareService = ReturnType<typeof createWorkspaceShareService>;

export function createWorkspaceShareService(options: WorkspaceShareServiceOptions) {
  const { host, logger } = options;
  const store = withMemberShares(options.store);
  const now = options.now ?? Date.now;
  const rooms = new Map<string, Set<Guest>>();
  const notices = new Map<string, { at: number; timer?: NodeJS.Timeout }>();
  /** Live rows waiting to be checked and passed on, per share. */
  const outbox = new Map<string, TimelineUpdate[]>();
  const runs = new Set<Run>();
  /** Guest messages to one chat are delivered one at a time. */
  const sending = new Map<string, Promise<unknown>>();
  const prompts = new Map<string, number[]>();
  const limitKeys = new Map<string, string>();
  const joins = new Map<string, number[]>();
  /** Per share: when the history read now running ends, and the one that starts after it. */
  const reads = new Map<string, { last: Promise<unknown>; next: Promise<SharedHistory> | null }>();
  /** Recent refused joins per share; every unknown id shares the "" entry. */
  const failures = new Map<string, number[]>();
  let guestNumber = 0;
  let ownerQueue: Promise<unknown> = Promise.resolve();
  let closed = false;

  const warn = (code: WorkspaceShareDiagnosticCode, message: string) =>
    logger.warn({ code }, message);
  const report = (error: unknown) =>
    warn(workspaceShareCode(error), "Workspace share check failed");

  /** Owner changes run one at a time. */
  function exclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = ownerQueue.then(task, task);
    ownerQueue = next.catch(() => undefined);
    return next;
  }

  const openShares = () => (store.readable ? store.list().filter((share) => !share.ended) : []);
  const openLinks = () => openShares().filter((share) => store.memberName(share.id) === undefined);

  /**
   * True while a guest can message the chat, or a message of theirs is still being worked on.
   * The agent manager then takes approvals from a person using the Owner's app only.
   */
  function isShared(agentId: string): boolean {
    if ([...runs].some((run) => run.agentId === agentId)) return true;
    return openShares().some((share) => share.agentId === agentId);
  }

  /**
   * True while a guest's message runs. The chat then gets none of this computer's Amble tools,
   * which reach its other chats, terminals and connected services.
   */
  function isGuestTurn(agentId: string): boolean {
    return [...runs].some((run) => run.agentId === agentId);
  }

  /** Ends guest connections and their work once the paid plan is gone. Links are kept. */
  function planChanged(): void {
    if (host.paid()) return;
    // Copied first: leaving removes the guest, and an empty room, from these.
    for (const room of Array.from(rooms.values()))
      for (const guest of Array.from(room)) {
        leave(guest);
        guest.port.closed(CODES.UNAVAILABLE);
      }
    for (const run of runs) stopRun(run);
  }

  function stopRun(run: Run): void {
    // Not awaited: this may run inside the very turn admission that the stop waits for.
    void host
      .stop(run.agentId, run.clientMessageId, run.steered)
      .catch(() => warn(CODES.UNAVAILABLE, "A guest's turn could not be stopped"));
  }

  const endedCode = (reason: string): WorkspaceShareDiagnosticCode =>
    reason === "expired" ? CODES.EXPIRED : CODES.ENDED;

  /** Ending is immediate: saved first, then guests are disconnected, then their work stops. */
  async function end(shareId: string, reason: string): Promise<void> {
    const changed = store.update((shares) => {
      const record = shares.find((share) => share.id === shareId);
      if (!record || record.ended) return false;
      record.ended = { at: now(), reason };
      return true;
    });
    if (!changed) return;
    const room = rooms.get(shareId);
    rooms.delete(shareId);
    outbox.delete(shareId);
    reads.delete(shareId);
    clearTimeout(notices.get(shareId)?.timer);
    notices.delete(shareId);
    for (const guest of room ?? []) guest.port.closed(endedCode(reason));
    for (const run of runs) if (run.shareId === shareId) stopRun(run);
  }

  /** The share if it is neither ended nor expired. Expiry is recorded when first seen. */
  async function live(shareId: string): Promise<ShareRecord> {
    const record = store.readable ? store.get(shareId) : undefined;
    if (!record) throw new WorkspaceShareError(CODES.ENDED);
    if (record.ended) throw new WorkspaceShareError(endedCode(record.ended.reason));
    if (now() >= record.expiresAt) {
      await end(shareId, "expired");
      throw new WorkspaceShareError(CODES.EXPIRED);
    }
    return record;
  }

  function agentRefusal(view: SharedAgentView | null): WorkspaceShareDiagnosticCode | null {
    if (!view) return CODES.AGENT_UNKNOWN;
    if (view.archived) return CODES.AGENT_ARCHIVED;
    if (view.managed) return CODES.AGENT_MANAGED;
    if (view.hasParent) return CODES.AGENT_HAS_PARENT;
    return null;
  }

  /** Why a stored share can no longer continue, or null. */
  async function endingReason(record: ShareRecord): Promise<string | null> {
    const view = await host.agent(record.agentId);
    if (!view) return "chat_deleted";
    if (view.archived) return "chat_archived";
    const workspace = await host.workspace(record.workspaceId);
    if (!workspace || workspace.archived) return "workspace_closed";
    return view.workspaceId !== record.workspaceId || agentRefusal(view) ? "changed" : null;
  }

  function requirePlan(): void {
    if (!host.paid()) throw new WorkspaceShareError(CODES.PLAN_REQUIRED);
  }

  /** The only gate for guest traffic, in both directions. */
  async function authorize(shareId: string): Promise<ShareRecord> {
    // A guest is not told about the owner's plan, only that the chat can't be reached.
    if (!host.paid()) throw new WorkspaceShareError(CODES.UNAVAILABLE);
    // A teammate's lease is read from the clock, so a computer that slept past it refuses at once.
    if (!store.memberAlive(shareId)) {
      await end(shareId, "revoked");
      throw new WorkspaceShareError(CODES.ENDED);
    }
    // Closing or archiving the chat, or changing what was shared, ends the share.
    const reason = await endingReason(await live(shareId));
    if (reason) {
      await end(shareId, reason);
      throw new WorkspaceShareError(CODES.ENDED);
    }
    // Read again: the checks above waited, and the share may have ended meanwhile.
    return live(shareId);
  }

  const namesIn = (shareId: string) => [...(rooms.get(shareId) ?? [])].map((guest) => guest.name);

  const present = (guest: Guest) => rooms.get(guest.shareId)?.has(guest) === true;

  /** The single exit for chat content: nothing is sent for a share that ended or ran out. */
  function emit(guest: Guest, frame: WorkspaceShareHostFrame): void {
    if (!present(guest)) return;
    const record = store.get(guest.shareId);
    if (!record || record.ended || now() >= record.expiresAt) return;
    if (!store.memberAlive(guest.shareId) || !host.paid()) return;
    guest.port.send(frame);
  }

  /** `newcomer` gets the names after its welcome instead. */
  function announceParticipants(shareId: string, newcomer?: Guest): void {
    const names = namesIn(shareId);
    for (const guest of rooms.get(shareId) ?? [])
      if (guest !== newcomer) emit(guest, { type: "amble.workspace-share.participants", names });
  }

  async function statusOf(share: ShareRecord): Promise<WorkspaceShareAgentStatus> {
    const view = await host.agent(share.agentId);
    if (!view || view.archived) return "unavailable";
    if (view.pendingPermissions > 0) return "waiting_for_owner";
    if (view.busy) return "working";
    return view.failed ? "error" : "idle";
  }

  function deliver(guest: Guest, update: TimelineUpdate): void {
    if (update.type === "reset") {
      load(guest);
      return;
    }
    if (guest.pending) guest.pending.push(update);
    else if (!alreadyCovered(guest.through, update.position))
      emit(guest, { type: "amble.workspace-share.item", item: update.item });
  }

  /**
   * The history, read at most once at a time for each share. Everyone who asks while a read runs
   * shares the next one, which starts after they asked and so misses none of their live rows.
   */
  function readHistory(shareId: string, agentId: string): Promise<SharedHistory> {
    const state = reads.get(shareId) ?? { last: Promise.resolve(), next: null };
    reads.set(shareId, state);
    if (state.next) return state.next;
    const start = () => {
      state.next = null;
      return host.history(agentId);
    };
    const next = state.last.then(start, start);
    state.next = next;
    state.last = next.catch(() => undefined);
    return next;
  }

  async function snapshot(guest: Guest): Promise<void> {
    if (!present(guest)) return;
    guest.pending = [];
    const share = await authorize(guest.shareId);
    const history = await readHistory(share.id, share.agentId);
    const status = await statusOf(share);
    // Loading takes time: nothing is sent for a share that ended meanwhile.
    const current = await authorize(guest.shareId);
    guest.through = history.through;
    const computerName = redactForArchive(host.computerName?.() ?? "")
      .trim()
      .slice(0, 200);
    emit(guest, {
      type: "amble.workspace-share.welcome",
      workspaceLabel: redactForArchive(current.workspaceLabel),
      title: redactForArchive(current.title),
      ...(computerName ? { computerName } : {}),
      status,
      expiresAt: current.expiresAt,
      guestName: guest.name,
      mode: guest.mode,
    });
    const [first = [], ...rest] = snapshotBatches(history.items);
    emit(guest, { type: "amble.workspace-share.snapshot", items: first });
    for (const items of rest) emit(guest, { type: "amble.workspace-share.snapshot_more", items });
    emit(guest, { type: "amble.workspace-share.participants", names: namesIn(guest.shareId) });
    const queued: TimelineUpdate[] = guest.pending ?? [];
    guest.pending = null;
    for (const update of queued) deliver(guest, update);
  }

  /** Reads and sends the history, one read at a time for each guest. */
  function load(guest: Guest): void {
    guest.pending ??= [];
    guest.loading = guest.loading
      .then(() => snapshot(guest))
      .catch((error: unknown) => {
        if (!present(guest)) return;
        report(error);
        leave(guest);
        guest.port.closed(workspaceShareCode(error));
      });
  }

  function leave(guest: Guest): void {
    const room = rooms.get(guest.shareId);
    if (!room?.delete(guest)) return;
    if (room.size === 0) rooms.delete(guest.shareId);
    else announceParticipants(guest.shareId);
  }

  /** Passes rows on in order, checking the share before each batch leaves. */
  async function pump(shareId: string): Promise<void> {
    for (;;) {
      const queue = outbox.get(shareId);
      if (!queue || queue.length === 0) break;
      const batch = queue.splice(0);
      await authorize(shareId);
      for (const update of batch)
        for (const guest of rooms.get(shareId) ?? []) deliver(guest, update);
    }
    outbox.delete(shareId);
  }

  function relayRow(shareId: string, update: TimelineUpdate): void {
    const queue = outbox.get(shareId);
    if (queue) {
      queue.push(update);
      return;
    }
    outbox.set(shareId, [update]);
    void pump(shareId).catch((error: unknown) => {
      outbox.delete(shareId);
      // An ended share has already disconnected its guests. Anything else makes them start over.
      for (const guest of rooms.get(shareId) ?? []) {
        leave(guest);
        guest.port.closed(workspaceShareCode(error));
      }
    });
  }

  /** Tells guests that the chat's state or the end time changed. */
  async function deliverNotice(shareId: string): Promise<void> {
    if (!rooms.has(shareId)) return;
    try {
      const status = await statusOf(await authorize(shareId));
      const { expiresAt } = await authorize(shareId);
      for (const guest of rooms.get(shareId) ?? [])
        emit(guest, { type: "amble.workspace-share.status", status, expiresAt });
    } catch {
      // Authorization failures close the connections through end().
    }
  }

  /** Coalesces a burst of changes into at most one notice per interval, never dropping the last. */
  function notify(shareId: string): void {
    if (closed || !rooms.has(shareId)) return;
    const state = notices.get(shareId) ?? { at: 0 };
    notices.set(shareId, state);
    if (state.timer) return;
    state.timer = setTimeout(
      () => {
        state.timer = undefined;
        state.at = Date.now();
        void deliverNotice(shareId);
      },
      Math.max(0, state.at + NOTICE_MS - Date.now()),
    );
    state.timer.unref?.();
  }

  /** The times within the last minute that `log` holds for `key`. */
  function lastMinute(log: Map<string, number[]>, key: string): number[] {
    const cutoff = now() - 60_000;
    return (log.get(key) ?? []).filter((at) => at > cutoff);
  }

  /** Counts one more for `key`, or refuses when the minute's allowance is used up. */
  function allow(log: Map<string, number[]>, key: string, limit: number): void {
    const recent = lastMinute(log, key);
    if (recent.length >= limit) throw new WorkspaceShareError(CODES.RATE_LIMITED);
    log.set(key, [...recent, now()]);
  }

  /** A wrong secret or unknown link. Both look the same to the caller. */
  async function refuseJoin(record: ShareRecord | undefined, key: string): Promise<never> {
    failures.set(key, [...lastMinute(failures, key), now()]);
    if (record && !record.ended) {
      const attempts = store.update((shares) => {
        const share = shares.find((candidate) => candidate.id === record.id);
        return share ? (share.failedAttempts += 1) : 0;
      });
      if (attempts >= MAX_FAILED_JOINS) await end(record.id, "too_many_attempts");
    }
    throw new WorkspaceShareError(CODES.INVITATION_INVALID);
  }

  function summary(share: ShareRecord): WorkspaceShareSummary {
    return {
      id: share.id,
      workspaceId: share.workspaceId,
      workspaceLabel: share.workspaceLabel,
      agentId: share.agentId,
      title: share.title,
      state: share.ended ? "ended" : "live",
      createdAt: share.createdAt,
      expiresAt: share.expiresAt,
      participants: namesIn(share.id),
      endedReason: share.ended?.reason ?? null,
      endedAt: share.ended?.at ?? null,
      mode: modeOf(share),
    };
  }

  function required(shareId: string): ShareRecord {
    const found = store.get(shareId);
    if (!found) throw new WorkspaceShareError(CODES.DENIED);
    return found;
  }

  async function expireDue(): Promise<void> {
    for (const share of openShares()) if (now() >= share.expiresAt) await end(share.id, "expired");
  }

  /** Ends shares whose chat or workspace went away. */
  async function reconcile(agentId?: string): Promise<void> {
    if (closed) return;
    for (const share of openShares()) {
      if (agentId !== undefined && share.agentId !== agentId) continue;
      const reason = await endingReason(share).catch(() => null);
      if (reason) await end(share.id, reason);
    }
  }

  async function sweep(): Promise<void> {
    if (!store.readable) return;
    await expireDue();
    await reconcile();
    const cutoff = now() - KEEP_ENDED_MS;
    const stale = (share: ShareRecord) => !!share.ended && share.ended.at < cutoff;
    if (store.list().some(stale))
      store.update((shares) => {
        for (let index = shares.length - 1; index >= 0; index -= 1)
          if (stale(shares[index]!)) shares.splice(index, 1);
      });
  }

  /** Closing the chat's tab, on whichever device reported it, ends the share. */
  const unsubscribeLabels = host.onChatLabels((agentId, labels) => {
    if (closed || !closesChat(labels)) return;
    for (const share of openShares())
      if (share.agentId === agentId) void end(share.id, "chat_closed").catch(report);
  });
  const unsubscribeAgents = host.onAgentChange((agentId) => {
    if (closed) return;
    const affected = openShares().filter((share) => share.agentId === agentId);
    if (affected.length === 0) return;
    void reconcile(agentId).catch(report);
    for (const share of affected) notify(share.id);
  });
  const unsubscribeTimeline = host.onTimeline(
    (agentId) => rooms.size > 0 && openShares().some((share) => share.agentId === agentId),
    (agentId, update) => {
      if (closed) return;
      for (const share of openShares())
        if (share.agentId === agentId && rooms.has(share.id)) relayRow(share.id, update);
    },
  );
  const unsubscribeWorkspaces = host.onWorkspaceChange(() => {
    void reconcile().catch(report);
  });
  const timer = setInterval(() => void sweep().catch(report), SWEEP_MS);
  timer.unref?.();

  /** The chat the Owner asked about, and why it cannot be shared now. */
  async function shareTarget(agentId: string) {
    const view = await host.agent(agentId);
    if (!view) throw new WorkspaceShareError(CODES.AGENT_UNKNOWN);
    const workspace = view.workspaceId ? await host.workspace(view.workspaceId) : null;
    if (!workspace || workspace.archived)
      throw new WorkspaceShareError(CODES.WORKSPACE_UNAVAILABLE);
    let refusal = agentRefusal(view);
    if (!refusal && openLinks().some((share) => share.agentId === agentId))
      refusal = CODES.AGENT_ALREADY_SHARED;
    return { view, workspace, refusal };
  }

  async function deliverPrompt(guest: Guest, agentId: string, text: string): Promise<void> {
    const view = await host.agent(agentId);
    if (!view) throw new WorkspaceShareError(CODES.AGENT_UNKNOWN);
    // Sending into a waiting request would dismiss it, which is answering it.
    if (view.pendingPermissions > 0) throw new WorkspaceShareError(CODES.AGENT_BUSY);
    await authorize(guest.shareId);
    const run: Run = {
      shareId: guest.shareId,
      agentId,
      clientMessageId: `${WORKSPACE_SHARE_MESSAGE_ID_PREFIX}${randomUUID()}`,
      steered: false,
    };
    runs.add(run);
    let accepted: Awaited<ReturnType<WorkspaceShareHost["send"]>>;
    try {
      accepted = await host.send(
        agentId,
        formatGuestPrompt(guest.name, text),
        run.clientMessageId,
        async () => void (await authorize(guest.shareId)),
      );
    } catch (error) {
      runs.delete(run);
      throw error;
    }
    run.steered = accepted.steered;
    void accepted.done
      .catch(() => warn(CODES.UNAVAILABLE, "A guest's turn ended with an error"))
      .finally(() => {
        runs.delete(run);
        notify(run.shareId);
      });
    // Ended while the message was on its way: stop it, now that we know where it went. A removed
    // teammate's share is already gone, which counts as ended.
    const after = store.get(run.shareId);
    if (!after || after.ended) stopRun(run);
    notify(run.shareId);
  }

  async function prompt(guest: Guest, text: string): Promise<void> {
    // Checked against the saved share, as well as the guest's own copy of the mode.
    if (guest.mode !== "send" || modeOf(required(guest.shareId)) !== "send")
      throw new WorkspaceShareError(CODES.DENIED);
    // A guest who was disconnected is told why, if the share itself is over.
    const { agentId } = await authorize(guest.shareId);
    if (!present(guest)) throw new WorkspaceShareError(CODES.ENDED);
    if (!text.trim() || text.length > WORKSPACE_SHARE_MAX_PROMPT_CHARS)
      throw new WorkspaceShareError(CODES.LIMIT_REACHED);
    // A teammate gets a new share each time they open a chat, so theirs is counted by person.
    allow(prompts, limitKeys.get(guest.shareId) ?? guest.shareId, MAX_PROMPTS_PER_MINUTE);
    const send = () => deliverPrompt(guest, agentId, text);
    const next = (sending.get(agentId) ?? Promise.resolve()).then(send, send);
    sending.set(
      agentId,
      next.catch(() => undefined),
    );
    return next;
  }

  return {
    isShared,
    isGuestTurn,
    planChanged,
    reconcile,
    sweep,

    /** Whether a browser's local-network proof belongs to a link that can still be joined. */
    allowsLanProof(proof: string, serverId: string): boolean {
      if (!/^[A-Za-z0-9_-]{43}$/.test(proof)) return false;
      const supplied = Buffer.from(proof, "base64url");
      if (supplied.length !== 32) return false;
      return store.list().some((share) => {
        if (share.ended || now() >= share.expiresAt) return false;
        const expected = createHmac("sha256", Buffer.from(share.secretDigest, "hex"))
          .update(workspaceShareLanProofMessage(serverId))
          .digest();
        return timingSafeEqual(supplied, expected);
      });
    },

    // ---- Owner ----------------------------------------------------------------------------

    async inspect(agentId: string) {
      await expireDue();
      const { view, workspace, refusal } = await shareTarget(agentId);
      const routes = host.routes();
      const code = host.paid() ? refusal : CODES.PLAN_REQUIRED;
      return {
        workspaceLabel: workspace.label,
        title: view.title,
        eligible: code === null,
        code,
        mode: view.mode,
        reachable: { lan: routes.lan !== undefined, relay: routes.relay !== undefined },
      };
    },

    /** `acceptedRisk` says the Owner accepted the warning. */
    create(
      agentId: string,
      acceptedRisk?: boolean,
      choice: { mode?: WorkspaceShareMode; durationMs?: number } = {},
    ) {
      return exclusive(async () => {
        requirePlan();
        await expireDue();
        if (openLinks().length >= MAX_LIVE_SHARES)
          throw new WorkspaceShareError(CODES.LIMIT_REACHED);
        const routes = host.routes();
        if (!routes.relay && !routes.lan) throw new WorkspaceShareError(CODES.NO_ROUTE);
        const { view, workspace, refusal } = await shareTarget(agentId);
        if (refusal) throw new WorkspaceShareError(refusal);
        if (acceptedRisk !== true) throw new WorkspaceShareError(CODES.CONFIRMATION_REQUIRED);
        const secret = randomBytes(32).toString("base64url");
        const durationMs = clampShareDuration(choice.durationMs);
        const created: ShareRecord = {
          id: randomUUID(),
          createdAt: now(),
          workspaceId: workspace.id,
          workspaceLabel: workspace.label.slice(0, 200),
          agentId,
          title: view.title.slice(0, 200),
          secretDigest: digest(secret),
          expiresAt: now() + durationMs,
          mode: choice.mode === "view" ? "view" : "send",
          durationMs,
          failedAttempts: 0,
          ended: null,
        };
        const invitation = encodeWorkspaceShareLink({
          shareId: created.id,
          secret,
          expiresAt: created.expiresAt,
          ...routes,
        });
        store.update((shares) => {
          shares.push(created);
        });
        host.markPendingPermissions(agentId);
        return { invitation, share: summary(required(created.id)) };
      });
    },

    async list(): Promise<WorkspaceShareSummary[]> {
      if (!store.readable) throw new WorkspaceShareError(CODES.STORAGE_FAILED);
      await expireDue();
      await reconcile();
      return store
        .list()
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(summary);
    },

    /** Not queued behind other Owner work: revoking never waits. */
    async revoke(shareId: string) {
      required(shareId);
      await end(shareId, "revoked");
      return summary(required(shareId));
    },

    /** Gives a link that has not ended another seven days from now. */
    renew(shareId: string) {
      return exclusive(async () => {
        requirePlan();
        required(shareId);
        await live(shareId);
        store.update((shares) => {
          const share = shares.find((candidate) => candidate.id === shareId);
          if (!share || share.ended) throw new WorkspaceShareError(CODES.ENDED);
          share.expiresAt = now() + clampShareDuration(share.durationMs);
        });
        notify(shareId);
        return summary(required(shareId));
      });
    },

    // ---- Teammates ------------------------------------------------------------------------

    /** Whether this chat may be offered to a teammate at all. */
    async shareable(agentId: string): Promise<boolean> {
      return agentRefusal(await host.agent(agentId)) === null;
    },

    /**
     * A share for one teammate, made by this computer after its own grant check. The caller ends
     * it when that person's access ends.
     */
    openMember(
      agentId: string,
      choice: { mode: WorkspaceShareMode; name: string; alive?: () => boolean; limitKey?: string },
    ) {
      return exclusive(async () => {
        requirePlan();
        await expireDue();
        const members = openShares().length - openLinks().length;
        if (members >= MAX_MEMBER_SHARES) throw new WorkspaceShareError(CODES.LIMIT_REACHED);
        const routes = host.routes();
        if (!routes.relay && !routes.lan) throw new WorkspaceShareError(CODES.NO_ROUTE);
        const view = await host.agent(agentId);
        const refusal = agentRefusal(view);
        if (!view || refusal) throw new WorkspaceShareError(refusal ?? CODES.AGENT_UNKNOWN);
        const workspace = view.workspaceId ? await host.workspace(view.workspaceId) : null;
        if (!workspace || workspace.archived)
          throw new WorkspaceShareError(CODES.WORKSPACE_UNAVAILABLE);
        const secret = randomBytes(32).toString("base64url");
        const record: ShareRecord = {
          id: randomUUID(),
          createdAt: now(),
          workspaceId: workspace.id,
          workspaceLabel: workspace.label.slice(0, 200),
          agentId,
          title: view.title.slice(0, 200),
          secretDigest: digest(secret),
          expiresAt: now() + MIN_DURATION_MS,
          mode: choice.mode,
          durationMs: MIN_DURATION_MS,
          failedAttempts: 0,
          ended: null,
        };
        store.addMember(record, choice.name, choice.alive);
        if (choice.limitKey) limitKeys.set(record.id, choice.limitKey);
        host.markPendingPermissions(agentId);
        return {
          shareId: record.id,
          invitation: encodeWorkspaceShareLink({
            shareId: record.id,
            secret,
            expiresAt: record.expiresAt,
            ...routes,
          }),
        };
      });
    },

    /** Disconnects the teammate and stops their work in the chat, at once. */
    async closeMember(shareId: string): Promise<void> {
      if (store.memberName(shareId) === undefined) return;
      await end(shareId, "revoked");
      store.removeMember(shareId);
      limitKeys.delete(shareId);
    },

    // ---- Guests ---------------------------------------------------------------------------

    /** Anyone holding the link's secret joins, until the share is full or over. */
    async join(
      input: { shareId: string; secret: string; name?: string },
      port: GuestPort,
    ): Promise<GuestHandle> {
      const known = store.readable ? store.get(input.shareId) : undefined;
      const key = known ? known.id : "";
      if (lastMinute(failures, key).length >= MAX_FAILURES_PER_MINUTE)
        throw new WorkspaceShareError(CODES.RATE_LIMITED);
      if (!known || !sameDigest(known.secretDigest, input.secret)) return refuseJoin(known, key);
      await authorize(known.id);
      const room = rooms.get(known.id) ?? new Set<Guest>();
      // A teammate's invitation admits one connection, so passing it on lets nobody else in.
      const seats = store.memberName(known.id) === undefined ? WORKSPACE_SHARE_MAX_GUESTS : 1;
      if (room.size >= seats) throw new WorkspaceShareError(CODES.GUESTS_FULL);
      allow(joins, known.id, MAX_JOINS_PER_MINUTE);
      guestNumber += 1;
      // A teammate is named by this computer, never by what their app sends.
      const member = store.memberName(known.id);
      const requested = normalizeGuestName(member ?? input.name ?? "") || `Guest ${guestNumber}`;
      const guest: Guest = {
        shareId: known.id,
        mode: modeOf(known),
        name: uniqueGuestName(requested, namesIn(known.id)),
        port,
        pending: [],
        through: null,
        loading: Promise.resolve(),
      };
      // No await since the room was counted, so the cap cannot be passed.
      room.add(guest);
      rooms.set(known.id, room);
      return {
        start: () => {
          load(guest);
          announceParticipants(guest.shareId, guest);
        },
        mode: guest.mode,
        prompt: (text) => prompt(guest, text),
        rename(name) {
          const wanted = normalizeGuestName(name);
          if (wanted && member === undefined && present(guest))
            guest.name = uniqueGuestName(
              wanted,
              [...room].filter((other) => other !== guest).map((other) => other.name),
            );
          emit(guest, { type: "amble.workspace-share.renamed", guestName: guest.name });
          announceParticipants(guest.shareId);
        },
        leave: () => leave(guest),
      };
    },

    close() {
      closed = true;
      clearInterval(timer);
      for (const state of notices.values()) clearTimeout(state.timer);
      notices.clear();
      unsubscribeAgents();
      unsubscribeTimeline();
      unsubscribeWorkspaces();
      unsubscribeLabels();
      for (const room of rooms.values())
        for (const guest of room) guest.port.closed(CODES.UNAVAILABLE);
      rooms.clear();
      outbox.clear();
      reads.clear();
    },
  };
}
