import { create } from "zustand";
import type { TaskModeOrchestrationHint } from "@getpaseo/client/internal/task-mode";
import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";
import { retainAttachmentForGarbageCollection } from "@/attachments/gc-retention";
import type { ComposerAttachment } from "@/attachments/types";
import type { EditPlace } from "./edit-place";
import { dropHeldRecord, loadHeldRecords, localAttachmentIds, saveHeldRecord } from "./persist";

/** A message this device keeps until it can hand it to the host, across app restarts. */
export interface HeldMessage {
  /** Set when it is an edit of a message that was waiting on the host. */
  edit?: EditPlace;
  /** The message id it will carry to the host, so handing it over twice adds nothing. */
  id: string;
  text: string;
  attachments: ComposerAttachment[];
  taskMode: PromptTaskMode;
  orchestration?: TaskModeOrchestrationHint;
  attempts: number;
  error: string | null;
  /** Orders the messages of a chat, here and after a restart. */
  heldAt: number;
}

export interface HeldTarget {
  serverId: string;
  agentId: string;
}

interface HeldState {
  held: Record<string, HeldMessage[]>;
}

export const useHeldMessages = create<HeldState>(() => ({ held: {} }));

const NONE: readonly HeldMessage[] = [];
const releases = new Map<string, Array<() => void>>();

export function heldKey({ serverId, agentId }: HeldTarget): string {
  return `${serverId}\n${agentId}`;
}

export function heldTargets(): HeldTarget[] {
  return Object.keys(useHeldMessages.getState().held).map((key) => {
    const [serverId = "", agentId = ""] = key.split("\n");
    return { serverId, agentId };
  });
}

export function readHeld(target: HeldTarget): readonly HeldMessage[] {
  return useHeldMessages.getState().held[heldKey(target)] ?? NONE;
}

export function useHeld(target: HeldTarget): readonly HeldMessage[] {
  const key = heldKey(target);
  return useHeldMessages((state) => state.held[key] ?? NONE);
}

function write(key: string, messages: HeldMessage[]): void {
  useHeldMessages.setState((state) => {
    const held = { ...state.held };
    if (messages.length) held[key] = messages;
    else delete held[key];
    return { held };
  });
}

/** Keeps the message's local files from being collected while it waits here. */
function retain(message: HeldMessage): void {
  releases.set(
    message.id,
    localAttachmentIds(message.attachments).map(retainAttachmentForGarbageCollection),
  );
}

/** A time that sorts between the neighbours the message is placed between. */
function timeBetween(before: HeldMessage | undefined, after: HeldMessage | undefined): number {
  if (before && after) return (before.heldAt + after.heldAt) / 2;
  if (after) return after.heldAt - 1;
  return Math.max(Date.now(), (before?.heldAt ?? 0) + 1);
}

export function holdMessage(
  target: HeldTarget,
  message: Omit<HeldMessage, "attempts" | "error" | "heldAt">,
  position = Number.MAX_SAFE_INTEGER,
): void {
  const next = [...readHeld(target)];
  const at = Math.min(position, next.length);
  const held: HeldMessage = {
    ...message,
    attempts: 0,
    error: null,
    heldAt: timeBetween(next[at - 1], next[at]),
  };
  retain(held);
  next.splice(at, 0, held);
  write(heldKey(target), next);
  void saveHeldRecord({ ...target, message: held });
}

/** Brings back what was still waiting when the app last closed. */
export async function restoreHeld(): Promise<void> {
  for (const { serverId, agentId, message } of await loadHeldRecords()) {
    const target = { serverId, agentId };
    const current = readHeld(target);
    if (current.some((held) => held.id === message.id)) continue;
    const restored: HeldMessage = { ...message, attempts: 0, error: null };
    retain(restored);
    write(
      heldKey(target),
      [...current, restored].sort((left, right) => left.heldAt - right.heldAt),
    );
  }
}

/**
 * Puts a waiting message in front of another, or last when `beforeId` is null. This is the order
 * they are handed to the host. False when either message is no longer here.
 */
export function moveHeld(target: HeldTarget, messageId: string, beforeId: string | null): boolean {
  const next = [...readHeld(target)];
  const from = next.findIndex((message) => message.id === messageId);
  if (from < 0 || beforeId === messageId) return false;
  const [moved] = next.splice(from, 1) as [HeldMessage];
  const at = beforeId === null ? next.length : next.findIndex((message) => message.id === beforeId);
  if (at < 0) return false;
  const placed = { ...moved, heldAt: timeBetween(next[at - 1], next[at]) };
  next.splice(at, 0, placed);
  write(heldKey(target), next);
  void saveHeldRecord({ ...target, message: placed });
  return true;
}

export function updateHeld(
  target: HeldTarget,
  messageId: string,
  patch: Partial<Pick<HeldMessage, "attempts" | "error">>,
): void {
  const next = [...readHeld(target)];
  const index = next.findIndex((message) => message.id === messageId);
  if (index < 0) return;
  next[index] = Object.assign({}, next[index], patch);
  write(heldKey(target), next);
}

export function releaseHeld(target: HeldTarget, messageId: string): HeldMessage | null {
  const current = readHeld(target);
  const found = current.find((message) => message.id === messageId) ?? null;
  if (!found) return null;
  for (const release of releases.get(messageId) ?? []) release();
  releases.delete(messageId);
  void dropHeldRecord(messageId);
  write(
    heldKey(target),
    current.filter((message) => message.id !== messageId),
  );
  return found;
}

export function releaseHeldHost(serverId: string): void {
  for (const target of heldTargets()) {
    if (target.serverId !== serverId) continue;
    for (const message of readHeld(target)) releaseHeld(target, message.id);
  }
}
