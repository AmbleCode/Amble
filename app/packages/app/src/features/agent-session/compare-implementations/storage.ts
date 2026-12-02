import { z } from "zod";
import { AgentProfileSchema } from "@getpaseo/protocol/agent-profile";
import type { Comparison, ComparisonDraft, ComparisonPersistence, ComparisonScope } from "./model";

const run = z.object({
  workspaceId: z.string().regex(/^wks_[a-f0-9]{16}$/),
  agentId: z.string().min(1).max(256),
  branch: z.string().min(1).max(256),
  cwd: z.string().max(4096).nullable(),
  profile: AgentProfileSchema,
  status: z.enum([
    "pending",
    "prepared",
    "starting",
    "initializing",
    "running",
    "idle",
    "error",
    "closed",
    "unknown",
    "archived",
  ]),
  reviewedHead: z
    .string()
    .regex(/^[a-f0-9]{40,64}$/)
    .nullable(),
});
const comparison = z
  .object({
    version: z.literal(1),
    id: z.string().uuid(),
    task: z.string().max(32_000),
    createdAt: z.string().max(40),
    baseHead: z.string().regex(/^[a-f0-9]{40,64}$/),
    targetBranch: z.string().min(1).max(256),
    phase: z.enum(["preparing", "running", "review", "integrating", "integrated", "unknown"]),
    selected: z.union([z.literal(0), z.literal(1)]).nullable(),
    runs: z.tuple([run, run]),
  })
  .refine(
    (record) =>
      record.runs[0].workspaceId !== record.runs[1].workspaceId &&
      record.runs[0].agentId !== record.runs[1].agentId &&
      record.runs[0].branch !== record.runs[1].branch,
    "Comparison runs must be distinct",
  );
const draft = z.object({
  task: z.string().max(32_000),
  profiles: z.tuple([z.string().max(256), z.string().max(256)]),
});
export interface ComparisonKeyValueStorage {
  getAllKeys(): Promise<readonly string[]>;
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
export const comparisonStoragePrefix = (scope: ComparisonScope) =>
  `lyre.compare.v1:${JSON.stringify([scope.serverId, scope.projectId, scope.workspaceId, scope.cwd])}:`;
function boundedJson(value: unknown): string {
  const serialized = JSON.stringify(value);
  if (typeof serialized !== "string" || serialized.length > 128_000)
    throw new Error("COMPARE_STORAGE_UNAVAILABLE");
  return serialized;
}
/** One key per comparison avoids a shared history index and never evicts prior work. */
export function comparisonStorage(
  scope: ComparisonScope,
  storage: ComparisonKeyValueStorage,
): ComparisonPersistence {
  const prefix = comparisonStoragePrefix(scope);
  return {
    load: async () => {
      const keys = (await storage.getAllKeys()).filter((key) => key.startsWith(`${prefix}record:`));
      if (keys.length > 20) throw new Error("COMPARE_HISTORY_FULL");
      const records: Comparison[] = [];
      for (const key of keys) {
        const value = await storage.getItem(key);
        if (!value || value.length > 128_000) throw new Error("COMPARE_STORAGE_UNAVAILABLE");
        const record = comparison.parse(JSON.parse(value));
        if (key !== `${prefix}record:${record.id}`) throw new Error("COMPARE_STORAGE_UNAVAILABLE");
        records.push(record);
      }
      const savedDraft = await storage.getItem(`${prefix}draft`);
      if (savedDraft && savedDraft.length > 128_000) throw new Error("COMPARE_STORAGE_UNAVAILABLE");
      const loadedDraft: ComparisonDraft = savedDraft
        ? draft.parse(JSON.parse(savedDraft))
        : { task: "", profiles: ["", ""] };
      return {
        records: records.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        draft: loadedDraft,
      };
    },
    save: async (record) => {
      await storage.setItem(`${prefix}record:${record.id}`, boundedJson(comparison.parse(record)));
    },
    saveDraft: async (value) => {
      await storage.setItem(`${prefix}draft`, boundedJson(draft.parse(value)));
    },
  };
}
