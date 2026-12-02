import { create } from "zustand";
import { formatCaughtValue } from "@/components/root-error-details";
import { connectionFailureCode } from "@/utils/connection-failure";
import type { ClientErrorEntry, ClientErrorSource } from "./types";

export const MAX_CLIENT_ERROR_ENTRIES = 50;
export const CLIENT_ERROR_MESSAGE_MAX_CHARS = 4_000;
export const CLIENT_ERROR_STACK_MAX_CHARS = 4_000;
const CLIENT_ERROR_DEDUPE_WINDOW_MS = 5_000;

export interface CaptureClientErrorInput {
  source: ClientErrorSource;
  error?: unknown;
  message?: string;
  code?: string | null;
  stack?: string | null;
  hostServerId?: string | null;
}

export function boundClientErrorText(text: string, maxChars: number): string {
  const normalized = text.trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars)}\n[truncated]`;
}

/**
 * The message an entry would carry for this input, unbounded. `capture.ts` reuses
 * this so the persisted error history and the in-memory crash list describe the
 * same failure with one formatting rule.
 */
export function resolveClientErrorMessage(input: CaptureClientErrorInput): string {
  const explicit = typeof input.message === "string" ? input.message.trim() : "";
  if (explicit) return explicit;
  if (input.error !== undefined && input.error !== null) {
    return formatCaughtValue(input.error);
  }
  return "";
}

function resolveCode(input: CaptureClientErrorInput, message: string): string | null {
  const explicit = typeof input.code === "string" ? input.code.trim() : "";
  return explicit || connectionFailureCode(message);
}

interface ClientErrorState {
  entries: ClientErrorEntry[];
  capture: (input: CaptureClientErrorInput) => ClientErrorEntry | null;
  clear: () => void;
}

let nextClientErrorId = 1;

export const useClientErrorStore = create<ClientErrorState>((set, get) => ({
  entries: [],
  capture: (input) => {
    const message = boundClientErrorText(
      resolveClientErrorMessage(input),
      CLIENT_ERROR_MESSAGE_MAX_CHARS,
    );
    if (!message) return null;
    const code = resolveCode(input, message);
    const entries = get().entries;
    const last = entries[entries.length - 1];
    if (
      last &&
      last.source === input.source &&
      last.code === code &&
      last.message === message &&
      Date.now() - Date.parse(last.at) < CLIENT_ERROR_DEDUPE_WINDOW_MS
    ) {
      return null;
    }
    const entry: ClientErrorEntry = {
      id: nextClientErrorId++,
      at: new Date().toISOString(),
      source: input.source,
      code,
      message,
      stack: input.stack ? boundClientErrorText(input.stack, CLIENT_ERROR_STACK_MAX_CHARS) : null,
      hostServerId: input.hostServerId?.trim() || null,
    };
    set({ entries: [...entries, entry].slice(-MAX_CLIENT_ERROR_ENTRIES) });
    return entry;
  },
  clear: () => set({ entries: [] }),
}));

export function captureClientError(input: CaptureClientErrorInput): ClientErrorEntry | null {
  return useClientErrorStore.getState().capture(input);
}

export function getClientErrorEntries(): ClientErrorEntry[] {
  return useClientErrorStore.getState().entries;
}

export function getLatestClientErrorEntry(): ClientErrorEntry | null {
  const entries = getClientErrorEntries();
  return entries[entries.length - 1] ?? null;
}

export function getClientErrorEntriesForHost(serverId: string | null): ClientErrorEntry[] {
  if (!serverId) return [];
  return getClientErrorEntries().filter((entry) => entry.hostServerId === serverId);
}
