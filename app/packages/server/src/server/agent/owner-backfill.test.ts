import { afterEach, beforeEach, describe, expect, test } from "vitest";
import os from "node:os";
import path from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentStorage, type StoredAgentRecord } from "./agent-storage.js";
import { backfillLegacyAgentOwners } from "./owner-backfill.js";

function record(id: string, overrides: Partial<StoredAgentRecord> = {}): StoredAgentRecord {
  const now = new Date().toISOString();
  return {
    id,
    provider: "claude",
    cwd: "C:/project",
    createdAt: now,
    updatedAt: now,
    title: null,
    lastStatus: "closed",
    config: null,
    persistence: null,
    workspaceId: "w1",
    ...overrides,
  } as StoredAgentRecord;
}

describe("backfillLegacyAgentOwners", () => {
  let dir: string;
  let storage: AgentStorage;
  const logger = createTestLogger();

  beforeEach(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), "owner-backfill-"));
    storage = new AgentStorage(dir, logger);
    await storage.initialize();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("stamps only ownerless, active, non-internal records and is idempotent", async () => {
    await storage.upsert(record("legacy"));
    await storage.upsert(record("no-workspace", { workspaceId: undefined }));
    await storage.upsert(record("internal", { internal: true }));
    await storage.upsert(record("archived", { archivedAt: new Date().toISOString() }));
    await storage.upsert(
      record("daemon", { owner: { kind: "daemon", daemonId: "d", executionId: "e" } }),
    );
    await storage.upsert(
      record("remote", {
        restartRecovery: { principalId: "device-9" } as StoredAgentRecord["restartRecovery"],
      }),
    );

    const options = { agentStorage: storage, localOwnerPrincipalId: "owner", logger };
    expect(await backfillLegacyAgentOwners(options)).toBe(1);
    expect((await storage.get("legacy"))?.owner).toEqual({ kind: "device", principalId: "owner" });
    for (const id of ["no-workspace", "internal", "archived", "remote"])
      expect((await storage.get(id))?.owner).toBeUndefined();
    expect((await storage.get("daemon"))?.owner?.kind).toBe("daemon");
    expect(await backfillLegacyAgentOwners(options)).toBe(0);
  });
});
