import { create } from "zustand";
import type { TaskModeOrchestrationHint } from "@getpaseo/client/internal/task-mode";
import type { PromptTaskMode } from "@getpaseo/protocol/task-mode";
import { retainAttachmentForGarbageCollection } from "@/attachments/gc-retention";
import type { ComposerAttachment } from "@/attachments/types";
import type { EditPlace } from "./edit-place";

/** A message this device keeps only until it can hand it to the host. */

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
export function holdMessage(
  target: HeldTarget,
  message: Omit<HeldMessage, "attempts" | "error">,
  position = Number.MAX_SAFE_INTEGER,
): void {
  const key = heldKey(target);
  releases.set(
    message.id,
    message.attachments.flatMap((attachment) =>
      attachment.kind === "image"
        ? [retainAttachmentForGarbageCollection(attachment.metadata.id)]
        : [],
    ),
  );
  const next = [...readHeld(target)];
  next.splice(position, 0, { ...message, attempts: 0, error: null });
  write(key, next);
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
