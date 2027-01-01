// Terminals the app has opened a tab for before the host confirmed them. Adapted from Paseo's
// optimistic terminal open (Apache-2.0, getpaseo/paseo PR 15044) to Amble's workspace screen.
import type { TerminalKeyInput } from "@getpaseo/protocol/terminal-key-input";
import { create } from "zustand";

export type PendingTerminalInput =
  | { type: "data"; data: string }
  | { type: "key"; input: TerminalKeyInput };

export interface PendingTerminal {
  serverId: string;
  workspaceId: string;
  status: "creating" | "created" | "failed";
  error: string | null;
  /** Typed before the terminal could take input, oldest first. */
  queue: PendingTerminalInput[];
}

export type PendingTerminalCreateResult = { kind: "created" } | { kind: "failed"; reason: string };

interface PendingTerminalRequest {
  /** Asks the host for the terminal. Must use the same id on every call. */
  create: () => Promise<PendingTerminalCreateResult>;
  /** Ends a terminal whose tab was closed before the host confirmed it. */
  discard: () => void;
}

const MAX_QUEUED_INPUTS = 512;

export const usePendingTerminalStore = create<{ terminals: Record<string, PendingTerminal> }>(
  () => ({ terminals: {} }),
);

const requests = new Map<string, PendingTerminalRequest>();

function read(terminalId: string): PendingTerminal | undefined {
  return usePendingTerminalStore.getState().terminals[terminalId];
}

function write(terminalId: string, next: PendingTerminal | null): void {
  usePendingTerminalStore.setState((state) => {
    const terminals = { ...state.terminals };
    if (next) {
      terminals[terminalId] = next;
    } else {
      delete terminals[terminalId];
    }
    return { terminals };
  });
}

function settle(
  terminalId: string,
  request: PendingTerminalRequest,
  result: PendingTerminalCreateResult,
): void {
  const current = read(terminalId);
  // The tab was closed while the host was still working.
  if (!current) {
    requests.delete(terminalId);
    if (result.kind === "created") request.discard();
    return;
  }
  if (result.kind === "created") {
    requests.delete(terminalId);
    write(terminalId, { ...current, status: "created", error: null });
    return;
  }
  write(terminalId, { ...current, status: "failed", error: result.reason });
}

async function run(terminalId: string, request: PendingTerminalRequest): Promise<void> {
  try {
    settle(terminalId, request, await request.create());
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    settle(terminalId, request, { kind: "failed", reason });
  }
}

export function startPendingTerminal(
  input: { terminalId: string; serverId: string; workspaceId: string },
  request: PendingTerminalRequest,
): void {
  const { terminalId, serverId, workspaceId } = input;
  requests.set(terminalId, request);
  write(terminalId, { serverId, workspaceId, status: "creating", error: null, queue: [] });
  void run(terminalId, request);
}

export function retryPendingTerminal(terminalId: string): void {
  const current = read(terminalId);
  const request = requests.get(terminalId);
  if (current?.status !== "failed" || !request) return;
  write(terminalId, { ...current, status: "creating", error: null });
  void run(terminalId, request);
}

export function queuePendingTerminalInput(
  terminalId: string,
  entry: PendingTerminalInput,
): boolean {
  const current = read(terminalId);
  if (!current) return false;
  write(terminalId, { ...current, queue: [...current.queue, entry].slice(-MAX_QUEUED_INPUTS) });
  return true;
}

/** Hands over what was typed once the terminal can take it, and stops tracking the terminal. */
export function takePendingTerminalInput(terminalId: string): PendingTerminalInput[] {
  const current = read(terminalId);
  if (current?.status !== "created") return [];
  write(terminalId, null);
  return current.queue;
}

/**
 * Forgets a terminal whose tab is closing. True when the host has no terminal to end yet, so the
 * caller must not ask it to.
 */
export function cancelPendingTerminal(terminalId: string): boolean {
  const current = read(terminalId);
  if (!current) return false;
  write(terminalId, null);
  if (current.status === "failed") requests.delete(terminalId);
  return current.status !== "created";
}

export function selectPendingTerminalIds(
  terminals: Record<string, PendingTerminal>,
  serverId: string,
  workspaceId: string,
): string[] {
  return Object.keys(terminals).filter(
    (id) => terminals[id]?.serverId === serverId && terminals[id]?.workspaceId === workspaceId,
  );
}
