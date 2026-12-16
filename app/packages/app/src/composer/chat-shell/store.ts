import { useCallback } from "react";
import { create } from "zustand";
import type { ChatShellRunResult } from "@getpaseo/protocol/chat-shell";

export interface ShellRun {
  id: number;
  command: string;
  /** Null while the command is running. */
  result: ChatShellRunResult | null;
}

/**
 * The last `!command` of each chat. Memory only: neither the command nor its output is written to
 * the conversation or to device storage.
 */
const MAX_KEPT_RUNS = 20;
const useShellRunStore = create<{ runs: ReadonlyMap<string, ShellRun> }>(() => ({
  runs: new Map(),
}));
let nextId = 1;

function chatKey(serverId: string, agentId: string): string {
  return JSON.stringify([serverId, agentId]);
}

function keep(key: string, run: ShellRun): void {
  useShellRunStore.setState(({ runs }) => {
    const next = new Map(runs);
    next.delete(key);
    next.set(key, run);
    for (const oldest of next.keys()) {
      if (next.size <= MAX_KEPT_RUNS) break;
      next.delete(oldest);
    }
    return { runs: next };
  });
}

export function readShellRun(serverId: string, agentId: string): ShellRun | null {
  return useShellRunStore.getState().runs.get(chatKey(serverId, agentId)) ?? null;
}

export function dismissShellRun(serverId: string, agentId: string): void {
  useShellRunStore.setState(({ runs }) => {
    const next = new Map(runs);
    next.delete(chatKey(serverId, agentId));
    return { runs: next };
  });
}

export async function startShellRun(input: {
  serverId: string;
  agentId: string;
  command: string;
  run: (agentId: string, command: string) => Promise<ChatShellRunResult>;
}): Promise<void> {
  const key = chatKey(input.serverId, input.agentId);
  const id = nextId++;
  keep(key, { id, command: input.command, result: null });
  let result: ChatShellRunResult;
  try {
    const { output, exitCode, truncated, timedOut, error } = await input.run(
      input.agentId,
      input.command,
    );
    result = { output, exitCode, truncated, timedOut, error };
  } catch (error) {
    result = {
      output: "",
      exitCode: null,
      truncated: false,
      timedOut: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  // A newer command owns the card now, or the person dismissed it.
  if (useShellRunStore.getState().runs.get(key)?.id !== id) return;
  keep(key, { id, command: input.command, result });
}

export function useShellRun(serverId: string, agentId: string) {
  const value = useShellRunStore(({ runs }) => runs.get(chatKey(serverId, agentId)) ?? null);
  const dismiss = useCallback(() => dismissShellRun(serverId, agentId), [serverId, agentId]);
  return { value, dismiss };
}
