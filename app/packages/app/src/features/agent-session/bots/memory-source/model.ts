import type { SongBotMemorySourceView } from "@getpaseo/protocol/song-bot-memory-source";
import type {
  SongConnectionCatalog,
  SongConnectionMonitorOperation,
} from "@getpaseo/protocol/song-connections";

export const MEMORY_SOURCE_DURATIONS = [30, 90, 365] as const;
const DAY_MS = 86_400_000;
const MAX_ARGUMENTS = 16_000;

export interface MemoryOperationChoice {
  id: string;
  kind: "resource" | "tool";
  name: string;
  /** What `capture_monitor_source` is asked for; tool arguments are added from the form. */
  operation: { kind: "resource"; uri: string } | { kind: "tool"; name: string };
}

/**
 * What may be offered for app memory: enabled resources, and enabled tools the server marks
 * read-only with Ask first off. The computer checks the same and the operation's name again.
 */
export function eligibleOperations(catalog: SongConnectionCatalog | null): MemoryOperationChoice[] {
  if (!catalog?.enabled) return [];
  const resources = (catalog.resources ?? [])
    .filter((row) => row.enabled)
    .map<MemoryOperationChoice>((row) => ({
      id: `resource:${row.uri}`,
      kind: "resource",
      name: row.name || row.uri,
      operation: { kind: "resource", uri: row.uri },
    }));
  const tools = catalog.tools
    .filter((row) => row.enabled && row.readOnlyHint && !row.requiresApproval)
    .map<MemoryOperationChoice>((row) => ({
      id: `tool:${row.name}`,
      kind: "tool",
      name: row.title || row.name,
      operation: { kind: "tool", name: row.name },
    }));
  return [...resources, ...tools];
}

/** The tool's settings as typed: a JSON object, or null when it is not one. */
export function parseArguments(text: string): Record<string, unknown> | null {
  const trimmed = text.trim() || "{}";
  if (trimmed.length > MAX_ARGUMENTS) return null;
  try {
    const value: unknown = JSON.parse(trimmed);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function captureOperation(
  choice: MemoryOperationChoice,
  argumentsText: string,
): SongConnectionMonitorOperation | null {
  if (choice.operation.kind === "resource") return choice.operation;
  const args = parseArguments(argumentsText);
  return args ? { ...choice.operation, arguments: args } : null;
}

export function expiryFrom(now: number, days: number): number {
  return now + days * DAY_MS;
}

export type MemorySourceStatusKey =
  | "statusOk"
  | "statusWaiting"
  | "statusFailed"
  | "statusNeedsReview"
  | "statusMemoryOff";

export function statusKey(view: Pick<SongBotMemorySourceView, "status">): MemorySourceStatusKey {
  const keys: Record<SongBotMemorySourceView["status"], MemorySourceStatusKey> = {
    ok: "statusOk",
    waiting: "statusWaiting",
    failed: "statusFailed",
    needs_review: "statusNeedsReview",
    memory_off: "statusMemoryOff",
  };
  return keys[view.status];
}

export type MemorySourceSaveFailure = "notEligible" | "limit" | "saveFailed";

export function saveFailure(error: unknown): MemorySourceSaveFailure {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("SONG_MEMORY_SOURCE_NOT_ELIGIBLE")) return "notEligible";
  if (message.includes("SONG_MEMORY_SOURCE_LIMIT")) return "limit";
  return "saveFailed";
}
