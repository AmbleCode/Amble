import { expect, it } from "vitest";
import { comparisonStorage, comparisonStoragePrefix } from "./storage";
import type { ComparisonScope } from "./model";

const scope: ComparisonScope = {
  serverId: "host",
  projectId: "project",
  workspaceId: "workspace",
  cwd: "/repo",
};
function storage() {
  const entries = new Map<string, string>();
  return {
    entries,
    getAllKeys: async () => [...entries.keys()],
    getItem: async (key: string) => entries.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      entries.set(key, value);
    },
  };
}
it("keeps drafts scoped to computer, project, workspace and checkout", async () => {
  const kv = storage();
  const owner = comparisonStorage(scope, kv);
  const draft = { task: "Keep my unsent task", profiles: ["a", "b"] as [string, string] };
  await owner.saveDraft(draft);
  expect((await owner.load()).draft).toEqual(draft);
  for (const other of [
    { serverId: "other" },
    { projectId: "other" },
    { workspaceId: "other" },
    { cwd: "/other" },
  ]) {
    expect((await comparisonStorage({ ...scope, ...other }, kv).load()).draft.task).toBe("");
  }
  expect(kv.entries.size).toBe(1);
});
it("fails visibly on corrupted or oversized metadata without replacing it", async () => {
  const kv = storage();
  const key = `${comparisonStoragePrefix(scope)}record:bad`;
  kv.entries.set(key, "{bad");
  await expect(comparisonStorage(scope, kv).load()).rejects.toThrow();
  expect(kv.entries.get(key)).toBe("{bad");
  kv.entries.set(key, "x".repeat(128_001));
  await expect(comparisonStorage(scope, kv).load()).rejects.toThrow("COMPARE_STORAGE_UNAVAILABLE");
});
it("bounds the journal without evicting or deleting older records", async () => {
  const kv = storage();
  const prefix = comparisonStoragePrefix(scope);
  for (let i = 0; i < 21; i++) kv.entries.set(`${prefix}record:${i}`, "{}");
  await expect(comparisonStorage(scope, kv).load()).rejects.toThrow("COMPARE_HISTORY_FULL");
  expect(kv.entries.size).toBe(21);
});
