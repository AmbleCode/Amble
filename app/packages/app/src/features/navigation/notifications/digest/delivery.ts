import { i18n } from "@/i18n/i18next";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { getIsAppActivelyVisible } from "@/utils/app-visibility";
import { sendOsNotification } from "@/utils/os-notifications";
import type {
  AgentAttentionNotificationPayload,
  AgentAttentionReason,
} from "@getpaseo/protocol/agent-attention-notification";
import { isWorkspaceNotificationMuted } from "@getpaseo/protocol/workspace-notifications";
import { isAgentNotificationMuted } from "@getpaseo/protocol/agent-notifications";
import type { NotificationSender } from "@/features/navigation/notification-avatars";

import { useNotificationPreferences } from "../preferences";
import {
  buildCompletionDigestSummary,
  createCompletionDigestQueue,
  type CompletionDigestBatch,
  type QueuedCompletionNotification,
} from "./queue";

/**
 * Opt-in routine-completion digest for one device.
 *
 * A finished turn is routine: when the person enabled the digest, it waits in a
 * bounded queue and is sent as one summary when the interval elapses. Permission
 * requests, failures and terminal attention are never queued. Everything that
 * already gates delivery upstream — My prompts only / All activity / Off,
 * workspace mute, presence routing and focused-conversation suppression — keeps
 * running before a notification reaches this module, and the queue re-checks
 * mute, focus and scope again at send time so a decision made during the wait is
 * honored.
 *
 * This module owns local OS delivery only. The host still decides recipient
 * routing and still sends remote push immediately, so a digest never delays a
 * push and never changes what the host is allowed to send.
 */

const queue = createCompletionDigestQueue();

const summaryCopy = {
  title: (count: number) => i18n.t("settings.notifications.digest.summary.title", { count }),
  more: (count: number) => i18n.t("settings.notifications.digest.summary.more", { count }),
  truncated: () => i18n.t("settings.notifications.digest.summary.truncated"),
};

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribePreferences: (() => void) | null = null;
let consumers = 0;

function intervalMs(intervalMinutes: number): number {
  // A stored cadence can exceed a JS timer's maximum delay.
  return Math.min(Math.max(1, intervalMinutes) * 60_000, 2_147_483_647);
}

function clearFlushTimer(): void {
  if (!flushTimer) return;
  clearTimeout(flushTimer);
  flushTimer = null;
}

function readStringField(data: Record<string, unknown> | undefined, key: string): string | null {
  const value = data?.[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function resolveWorkspaceLabel(serverId: string, workspaceId: string): string | undefined {
  const workspace = useSessionStore.getState().sessions[serverId]?.workspaces.get(workspaceId);
  const label = workspace?.title?.trim() || workspace?.name?.trim();
  return label || undefined;
}

/** True while the person is looking at exactly this conversation. */
function isFocusedHere(entry: QueuedCompletionNotification): boolean {
  if (!getIsAppActivelyVisible()) return false;
  const agentId = readStringField(entry.payload.data, "agentId");
  if (!agentId) return false;
  return useSessionStore.getState().sessions[entry.serverId]?.focusedAgentId === agentId;
}

function isAgentMutedNow(serverId: string, data: Record<string, unknown> | undefined): boolean {
  const agentId = readStringField(data, "agentId");
  if (!agentId) return false;
  return isAgentNotificationMuted(
    useNotificationPreferences.getState().agentMutes[serverId],
    agentId,
  );
}

function isMutedNow(entry: QueuedCompletionNotification): boolean {
  const mutes = useNotificationPreferences.getState().workspaceMutes[entry.serverId];
  return (
    isWorkspaceNotificationMuted(mutes, entry.workspaceId) ||
    isAgentMutedNow(entry.serverId, entry.payload.data)
  );
}

/**
 * Re-check the scope a queued notice belongs to. A host this device no longer
 * tracks, a workspace the host has stopped publishing — revoked access, a
 * removed project — and an offline computer all mean the queued completion no
 * longer describes anything this person can open, so it is dropped rather than
 * announced. The host still authorizes every read; this only stops the client
 * from holding a notice about scope it has lost.
 */
function isStaleScope(entry: QueuedCompletionNotification): boolean {
  const session = useSessionStore.getState().sessions[entry.serverId];
  if (!session) return true;
  if (!session.workspaces.has(entry.workspaceId)) return true;
  return !isHostRuntimeConnected(getHostRuntimeStore().getSnapshot(entry.serverId));
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushCompletionDigest();
  }, intervalMs(useNotificationPreferences.getState().completionDigest.intervalMinutes));
}

/**
 * Queue a routine completion. Returns false when the person has not opted in,
 * when preferences are still loading, or when the notice carries no workspace
 * identity or belongs to a muted workspace — each case falls through to the
 * ordinary delivery path, which re-applies its own mute check.
 */
function queueCompletion(payload: AgentAttentionNotificationPayload): boolean {
  const state = useNotificationPreferences.getState();
  if (!useNotificationPreferences.persist.hasHydrated() || !state.completionDigest.enabled)
    return false;
  const serverId = readStringField(payload.data, "serverId");
  const workspaceId = readStringField(payload.data, "workspaceId");
  if (!serverId || !workspaceId) return false;
  if (isWorkspaceNotificationMuted(state.workspaceMutes[serverId], workspaceId)) return false;
  if (isAgentMutedNow(serverId, payload.data)) return false;

  queue.add({
    payload: { title: payload.title, body: payload.body, data: payload.data },
    serverId,
    workspaceId,
    workspaceLabel: resolveWorkspaceLabel(serverId, workspaceId),
  });
  scheduleFlush();
  return true;
}

/**
 * Send everything queued as at most one notification. Entries muted, focused or
 * out of scope since they were queued are dropped rather than announced, and
 * with alerts off on this device nothing is announced at all — checked here as
 * well as on preference change, so an unmounted owner cannot leak one.
 */
export function flushCompletionDigest(): void {
  clearFlushTimer();
  const batch: CompletionDigestBatch = queue.drain();
  if (useNotificationPreferences.getState().mode === "off") return;
  const entries = batch.entries.filter(
    (entry) => !isStaleScope(entry) && !isMutedNow(entry) && !isFocusedHere(entry),
  );
  if (entries.length === 0) return;
  const summary = buildCompletionDigestSummary(
    { entries, truncated: batch.droppedCount > 0 },
    summaryCopy,
  );
  if (!summary) return;
  const send = flushSender ?? sendOsNotification;
  void send({ title: summary.title, body: summary.body, data: summary.data });
}

let flushSender: typeof sendOsNotification | null = null;

/** Amble: Android's background connection shows summaries itself; `sendOsNotification` cannot. */
export function setCompletionDigestSender(send: typeof sendOsNotification | null): void {
  flushSender = send;
}

/** Drop queued completions without announcing them. Used when alerts go Off. */
export function discardCompletionDigest(): void {
  clearFlushTimer();
  queue.drain();
}

/** Completions waiting for the next interval. Exposed for tests and diagnostics. */
export function pendingCompletionDigestCount(): number {
  return queue.size;
}

/**
 * Deliver one host attention notice. Routine completions join the digest when
 * the person enabled it; anything asking for a decision stays immediate.
 *
 * With alerts off on this device nothing is queued and nothing is sent here. The
 * callers already apply that gate; repeating it keeps this entry point honest on
 * its own, including for a queued notice that drains after the change.
 */
export function deliverAttentionNotification(input: {
  reason: AgentAttentionReason;
  payload: AgentAttentionNotificationPayload & { sender?: NotificationSender };
  send?: (payload: Parameters<typeof sendOsNotification>[0]) => Promise<boolean>;
}): void {
  if (useNotificationPreferences.getState().mode === "off") return;
  const serverId = readStringField(input.payload.data, "serverId");
  if (serverId && isAgentMutedNow(serverId, input.payload.data)) return;
  if (input.reason === "finished" && queueCompletion(input.payload)) return;
  const { title, body, data, sender } = input.payload;
  const send = input.send ?? sendOsNotification;
  void send({ title, body, data, ...(sender ? { sender } : {}) });
}

function onPreferencesChanged(
  state: ReturnType<typeof useNotificationPreferences.getState>,
  previous: ReturnType<typeof useNotificationPreferences.getState>,
): void {
  if (state.mode !== previous.mode) {
    // A queue holds notices admitted under the wider mode. Narrowing to My
    // prompts only or Off cannot be re-evaluated per notice — prompt provenance
    // is host-owned and never reaches this device — so the queue is discarded
    // rather than announced under a mode its entries no longer satisfy.
    if (state.mode !== "all") discardCompletionDigest();
    return;
  }
  if (state.completionDigest.enabled === previous.completionDigest.enabled) {
    if (
      state.completionDigest.intervalMinutes !== previous.completionDigest.intervalMinutes &&
      queue.size > 0
    ) {
      clearFlushTimer();
      scheduleFlush();
    }
    return;
  }
  if (!state.completionDigest.enabled) {
    // Turning the digest off drains what is already waiting instead of losing it.
    flushCompletionDigest();
  }
}

/**
 * Mount the digest for one delivery owner. Refcounted so several hosts, or a
 * React remount, cannot tear down a queue another owner still uses.
 */
export function startCompletionDigest(): void {
  consumers += 1;
  if (consumers > 1) return;
  unsubscribePreferences?.();
  unsubscribePreferences = useNotificationPreferences.subscribe(onPreferencesChanged);
}

/** Unmount one owner. The last release sends what is still queued, then stops the timer. */
export function disposeCompletionDigest(): void {
  if (consumers === 0) return;
  consumers -= 1;
  if (consumers > 0) return;
  unsubscribePreferences?.();
  unsubscribePreferences = null;
  flushCompletionDigest();
}
