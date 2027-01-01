import { describe, expect, it, vi } from "vitest";
import { clearLegacyReplicaCache } from "./legacy-cleanup.native";

const sqlite = vi.hoisted(() => ({ deleteDatabaseAsync: vi.fn() }));
const storage = vi.hoisted(() => ({ removeItem: vi.fn(async () => undefined) }));

vi.mock("expo-sqlite", () => sqlite);
vi.mock("@/storage/legacy-key-storage", () => ({ default: storage }));

describe("clearLegacyReplicaCache on phones", () => {
  it("deletes the row store under its earlier name", async () => {
    sqlite.deleteDatabaseAsync.mockResolvedValue(undefined);
    await clearLegacyReplicaCache();
    expect(sqlite.deleteDatabaseAsync).toHaveBeenCalledWith("paseo-replica-row-store.db");
    expect(storage.removeItem).toHaveBeenCalledWith("@paseo:replica-cache");
  });

  it("succeeds when there is no earlier database", async () => {
    sqlite.deleteDatabaseAsync.mockRejectedValue(new Error("Database not found"));
    await expect(clearLegacyReplicaCache()).resolves.toBeUndefined();
  });
});
