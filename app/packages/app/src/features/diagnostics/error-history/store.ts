import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { describeErrorCode } from "./catalogue";
import { boundContextValue } from "./sanitize";
import type {
  DeviceErrorEntry,
  DeviceKind,
  ErrorHistoryDeviceGroup,
  ErrorHistoryFilters,
  ErrorResolutionState,
  ErrorSeverity,
  ErrorTransport,
} from "./types";

export const ERROR_HISTORY_STORAGE_KEY = "amble-error-history-v1";
export const MAX_ERROR_ENTRIES_PER_DEVICE = 200;
export const MAX_ERROR_HISTORY_ENTRIES = 2000;
export const MAX_ERROR_CONTEXT_KEYS = 8;

const deviceKindSchema = z.enum(["app", "desktop", "host", "viewer"]);
const severitySchema = z.enum(["info", "warning", "error", "fatal"]);
const transportSchema = z.enum(["local", "direct", "relay", "socket", "unknown"]);
const resolutionSchema = z.enum(["open", "retrying", "resolved", "dismissed", "superseded"]);

const entrySchema = z.strictObject({
  id: z.string().min(1),
  at: z.string().min(1),
  deviceKind: deviceKindSchema,
  deviceId: z.string().min(1),
  deviceLabel: z.string(),
  code: z.string().min(1),
  severity: severitySchema,
  projectId: z.string().nullable(),
  sessionId: z.string().nullable(),
  workspaceId: z.string().nullable(),
  transport: transportSchema,
  resolutionState: resolutionSchema,
  userMessage: z.string(),
  context: z.record(z.string(), z.string()),
});

const persistedSchema = z.strictObject({ entries: z.array(entrySchema) });
type PersistedErrorHistory = z.infer<typeof persistedSchema>;

export interface RecordErrorInput {
  code: string;
  deviceKind: DeviceKind;
  deviceId: string;
  deviceLabel: string;
  severity?: ErrorSeverity;
  projectId?: string | null;
  sessionId?: string | null;
  workspaceId?: string | null;
  transport?: ErrorTransport;
  context?: Record<string, string>;
  at?: string;
}

export interface ErrorHistoryState {
  entries: DeviceErrorEntry[];
  record: (input: RecordErrorInput) => DeviceErrorEntry;
  setResolution: (id: string | readonly string[], state: ErrorResolutionState) => void;
  clearDevice: (deviceId: string) => void;
  clearAll: () => void;
}

export type ErrorHistoryStore = ReturnType<typeof createErrorHistoryStore>;

let idCounter = 0;

function nextEntryId(): string {
  idCounter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `${Date.now().toString(36)}-${idCounter.toString(36)}-${random}`;
}

function boundContext(context: Record<string, string> | undefined): Record<string, string> {
  if (!context) return {};
  const entries = Object.entries(context)
    .filter(([key, value]) => key.trim().length > 0 && typeof value === "string")
    .slice(0, MAX_ERROR_CONTEXT_KEYS);
  const bounded: Record<string, string> = {};
  for (const [key, value] of entries) {
    bounded[key] = boundContextValue(value);
  }
  return bounded;
}

function boundPerDevice(entries: DeviceErrorEntry[], deviceId: string): DeviceErrorEntry[] {
  const deviceEntries = entries.filter((entry) => entry.deviceId === deviceId);
  if (deviceEntries.length <= MAX_ERROR_ENTRIES_PER_DEVICE) return entries;
  const dropIds = new Set(
    deviceEntries
      .slice(0, deviceEntries.length - MAX_ERROR_ENTRIES_PER_DEVICE)
      .map((entry) => entry.id),
  );
  return entries.filter((entry) => !dropIds.has(entry.id));
}

function boundTotal(entries: DeviceErrorEntry[]): DeviceErrorEntry[] {
  return entries.length <= MAX_ERROR_HISTORY_ENTRIES
    ? entries
    : entries.slice(entries.length - MAX_ERROR_HISTORY_ENTRIES);
}

function sameSupersedeKey(left: DeviceErrorEntry, right: DeviceErrorEntry): boolean {
  return (
    left.deviceId === right.deviceId &&
    left.code === right.code &&
    left.projectId === right.projectId &&
    left.sessionId === right.sessionId
  );
}

export function createErrorHistoryStore(storage: StateStorage) {
  return create<ErrorHistoryState>()(
    persist(
      (set, get) => ({
        entries: [],
        record: (input) => {
          const described = describeErrorCode(input.code);
          const entry: DeviceErrorEntry = {
            id: nextEntryId(),
            at: input.at ?? new Date().toISOString(),
            deviceKind: input.deviceKind,
            deviceId: input.deviceId,
            deviceLabel: input.deviceLabel,
            code: described.code,
            severity: input.severity ?? described.severity,
            projectId: input.projectId ?? null,
            sessionId: input.sessionId ?? null,
            workspaceId: input.workspaceId ?? null,
            transport: input.transport ?? "unknown",
            resolutionState: "open",
            userMessage: described.userMessage,
            context: boundContext(input.context),
          };
          const existing = get().entries;
          const nextEntries: DeviceErrorEntry[] = [];
          for (const current of existing) {
            const supersede =
              current.resolutionState !== "resolved" &&
              current.resolutionState !== "dismissed" &&
              sameSupersedeKey(current, entry);
            nextEntries.push(
              supersede ? { ...current, resolutionState: "superseded" as const } : current,
            );
          }
          const next = boundTotal(boundPerDevice([...nextEntries, entry], entry.deviceId));
          set({ entries: next });
          return entry;
        },
        setResolution: (id, state) => {
          const ids = new Set(typeof id === "string" ? [id] : id);
          const nextEntries: DeviceErrorEntry[] = [];
          for (const entry of get().entries) {
            nextEntries.push(ids.has(entry.id) ? { ...entry, resolutionState: state } : entry);
          }
          set({ entries: nextEntries });
        },
        clearDevice: (deviceId) => {
          set({ entries: get().entries.filter((entry) => entry.deviceId !== deviceId) });
        },
        clearAll: () => set({ entries: [] }),
      }),
      {
        name: ERROR_HISTORY_STORAGE_KEY,
        storage: createValidatedPersistStorage(storage, persistedSchema),
        partialize: ({ entries }): PersistedErrorHistory => ({ entries }),
        merge: (saved, current) => {
          const parsed = persistedSchema.safeParse(saved);
          return parsed.success ? { ...current, entries: parsed.data.entries } : current;
        },
      },
    ),
  );
}

const passthroughStorage: StateStorage = {
  getItem: (name) => {
    try {
      return Promise.resolve(AsyncStorage.getItem(name)).catch(() => null);
    } catch {
      return Promise.resolve(null);
    }
  },
  setItem: (name, value) => {
    try {
      return Promise.resolve(AsyncStorage.setItem(name, value)).catch(() => undefined);
    } catch {
      return Promise.resolve(undefined);
    }
  },
  removeItem: (name) => {
    try {
      return Promise.resolve(AsyncStorage.removeItem(name)).catch(() => undefined);
    } catch {
      return Promise.resolve(undefined);
    }
  },
};

export const useErrorHistoryStore = createErrorHistoryStore(passthroughStorage);

export function getErrorHistoryEntries(): DeviceErrorEntry[] {
  return useErrorHistoryStore.getState().entries;
}

export function groupErrorEntriesByDevice(entries: DeviceErrorEntry[]): ErrorHistoryDeviceGroup[] {
  const groups = new Map<string, ErrorHistoryDeviceGroup>();
  for (const entry of entries) {
    const group = groups.get(entry.deviceId);
    if (group) {
      group.entries.push(entry);
      continue;
    }
    groups.set(entry.deviceId, {
      deviceId: entry.deviceId,
      deviceLabel: entry.deviceLabel,
      deviceKind: entry.deviceKind,
      entries: [entry],
    });
  }
  for (const group of groups.values()) {
    group.entries.sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  }
  return [...groups.values()].sort(
    (left, right) => Date.parse(right.entries[0]?.at ?? "") - Date.parse(left.entries[0]?.at ?? ""),
  );
}

export function filterErrorEntries(
  entries: DeviceErrorEntry[],
  filters: ErrorHistoryFilters | null | undefined,
): DeviceErrorEntry[] {
  if (!filters) return entries;
  const fromMs = filters.from ? Date.parse(filters.from) : Number.NaN;
  const toMs = filters.to ? Date.parse(filters.to) : Number.NaN;
  const hasFrom = Number.isFinite(fromMs);
  const hasTo = Number.isFinite(toMs);
  return entries.filter((entry) => {
    if (filters.deviceId && entry.deviceId !== filters.deviceId) return false;
    if (filters.code && entry.code !== filters.code) return false;
    if (
      filters.resolution &&
      filters.resolution !== "all" &&
      entry.resolutionState !== filters.resolution
    ) {
      return false;
    }
    const at = Date.parse(entry.at);
    if (hasFrom && !(at >= fromMs)) return false;
    if (hasTo && !(at <= toMs)) return false;
    return true;
  });
}

export function selectErrorHistoryDeviceIds(entries: DeviceErrorEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.deviceId))].sort();
}

export function selectErrorHistoryCodes(entries: DeviceErrorEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.code))].sort();
}
