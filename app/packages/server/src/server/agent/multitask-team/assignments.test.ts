import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TeamAssignmentStore, teamAssignmentDigest } from "./index.js";
import * as atomicFile from "../../atomic-file.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => removeTempDir(directory)));
});
async function fixture() {
  const directory = await createTempDir("team-assignments-", { cleanup: "manual" });
  directories.push(directory);
  const store = new TeamAssignmentStore(directory);
  const assignments = Array.from({ length: 2 }, (_, index) => ({
    title: `Worker ${index}`,
    objective: `Task ${index}`,
    provider: "test/model",
  }));
  const input = {
    parentId: "parent",
    requestId: "request",
    digest: teamAssignmentDigest(assignments),
    assignments,
  };
  return { directory, store, input };
}
const result = {
  success: true,
  requested: 2,
  started: 2,
  workers: [
    { index: 0, agentId: "a" },
    { index: 1, agentId: "b" },
  ],
};

describe("durable team assignment journal", () => {
  it("saves resolved model pairs at admission without changing request identity or replay", async () => {
    const { store, directory, input } = await fixture();
    const digest = input.digest;
    const providers = ["codex-work-account/vendor/current/model", "opencode/vendor/helper/model"];
    const expectedAssignments = providers.map((provider) => ({ provider }));
    const launch = vi.fn(async (journal) => {
      await journal.admitted(providers);
      expect(
        await new TeamAssignmentStore(directory).get(input.parentId, input.requestId),
      ).toMatchObject({
        phase: "launching",
        digest,
        assignments: expectedAssignments,
      });
      await journal.created(0, "a");
      await journal.created(1, "b");
      return result;
    });
    await store.run({ ...input, launch });
    expect(await new TeamAssignmentStore(directory).run({ ...input, launch })).toMatchObject({
      ...result,
      replayed: true,
    });
    expect(launch).toHaveBeenCalledOnce();
    expect((await store.get(input.parentId, input.requestId))?.digest).toBe(digest);
  });

  it("rejects a partial resolved-provider list before the launching checkpoint", async () => {
    const { store, directory, input } = await fixture();
    await expect(
      store.run({
        ...input,
        launch: async (journal) => {
          await journal.admitted(["codex/gpt-6.1-sol"]);
          return result;
        },
      }),
    ).rejects.toThrow("AGENT_MULTITASK_DISPATCH_INVALID");
    expect(
      await new TeamAssignmentStore(directory).get(input.parentId, input.requestId),
    ).toMatchObject({
      phase: "prepared",
      digest: input.digest,
      assignments: input.assignments,
    });
  });

  it("retains queued initial admission and its worker IDs after reconstruction and changed preferences", async () => {
    const { store, directory, input } = await fixture();
    const queued = { ...result, started: 0, queued: 2, queueRequestId: "initial:team" };
    const launch = vi.fn(async (journal) => {
      expect(journal.initialDispatch).toBe("queued");
      await journal.admitted();
      await journal.created(0, "a");
      await journal.created(1, "b");
      return queued;
    });
    await store.run({ ...input, initialDispatch: "queued", launch });
    expect(
      await new TeamAssignmentStore(directory).run({
        ...input,
        initialDispatch: "immediate",
        launch,
      }),
    ).toMatchObject({ ...queued, replayed: true });
    expect(await store.get(input.parentId, input.requestId)).toMatchObject({
      initialDispatch: "queued",
      assignments: [{ agentId: "a" }, { agentId: "b" }],
    });
    expect(launch).toHaveBeenCalledOnce();
  });

  it("persists every created identity before a prompt can run and replays after storage reconstruction", async () => {
    const { store, directory, input } = await fixture();
    const launch = vi.fn(async (journal) => {
      await journal.admitted();
      await Promise.all([journal.created(0, "a"), journal.created(1, "b")]);
      expect(
        (await new TeamAssignmentStore(directory).get("parent", "request"))?.assignments,
      ).toMatchObject([{ agentId: "a" }, { agentId: "b" }]);
      return result;
    });
    expect(await store.run({ ...input, launch })).toMatchObject({ ...result, replayed: false });
    expect(await new TeamAssignmentStore(directory).run({ ...input, launch })).toMatchObject({
      ...result,
      replayed: true,
    });
    expect(launch).toHaveBeenCalledOnce();
  });
  it("serializes simultaneous duplicate launch calls without creating another team", async () => {
    const { store, input } = await fixture();
    const launch = vi.fn(async (journal) => {
      await journal.admitted();
      return result;
    });
    const responses = await Promise.all([
      store.run({ ...input, launch }),
      store.run({ ...input, launch }),
    ]);
    expect(responses.map((item) => item.replayed)).toEqual([false, true]);
    expect(launch).toHaveBeenCalledOnce();
  });
  it("retains uncertain launches and refuses automatic replay after restart", async () => {
    const { store, directory, input } = await fixture();
    await expect(
      store.run({
        ...input,
        launch: async (journal) => {
          await journal.admitted();
          await journal.created(0, "created");
          throw new Error("crash");
        },
      }),
    ).rejects.toThrow("crash");
    const launch = vi.fn();
    const recovered = await new TeamAssignmentStore(directory).run({ ...input, launch });
    expect(recovered).toMatchObject({
      success: false,
      recoveryRequired: true,
      workers: [{ index: 0, createdAgentId: "created" }, { index: 1 }],
    });
    expect(launch).not.toHaveBeenCalled();
  });
  it("retains partial failure and rejects changed assignments under an admitted request ID", async () => {
    const { store, input } = await fixture();
    const partial = {
      ...result,
      success: false,
      started: 1,
      workers: [
        { index: 0, agentId: "a" },
        { index: 1, createdAgentId: "b", error: "denied" },
      ],
    };
    await store.run({
      ...input,
      launch: async (journal) => {
        await journal.admitted();
        return partial;
      },
    });
    const launch = vi.fn();
    expect(await store.run({ ...input, launch })).toMatchObject({
      ...partial,
      recoveryRequired: true,
    });
    await expect(store.run({ ...input, digest: "different", launch })).rejects.toThrow(
      "different assignments",
    );
    expect(launch).not.toHaveBeenCalled();
  });
  it("allows corrected preflight failures before any creation", async () => {
    const { store, input } = await fixture();
    await expect(
      store.run({
        ...input,
        launch: async () => {
          throw new Error("capacity");
        },
      }),
    ).rejects.toThrow("capacity");
    const launch = vi.fn(async (journal) => {
      await journal.admitted();
      return result;
    });
    expect(await store.run({ ...input, digest: "corrected", launch })).toMatchObject({
      success: true,
    });
    expect(launch).toHaveBeenCalledOnce();
  });
  it("keeps parent records separate and never treats path-like IDs as paths", async () => {
    const { store, input } = await fixture();
    await store.run({
      ...input,
      parentId: "../other",
      requestId: "../../escape",
      launch: async (journal) => {
        await journal.admitted();
        return result;
      },
    });
    expect(await store.list("parent")).toEqual([]);
    expect(await store.get("parent", "../../escape")).toBeNull();
    expect(await store.list("../other")).toHaveLength(1);
  });
  it("preserves corrupt records and refuses to overwrite or launch", async () => {
    const { store, directory, input } = await fixture();
    await store.run({
      ...input,
      launch: async (journal) => {
        await journal.admitted();
        return result;
      },
    });
    const parentDirectory = path.join(directory, (await readdir(directory))[0]);
    const file = path.join(parentDirectory, (await readdir(parentDirectory))[0]);
    await writeFile(file, "broken");
    const launch = vi.fn();
    await expect(new TeamAssignmentStore(directory).run({ ...input, launch })).rejects.toThrow(
      "AGENT_MULTITASK_DISPATCH_INVALID",
    );
    expect(await readFile(file, "utf8")).toBe("broken");
    expect(launch).not.toHaveBeenCalled();
  });
  it("canonicalizes object key order but preserves worker order", () => {
    expect(teamAssignmentDigest({ a: 1, b: 2 })).toBe(teamAssignmentDigest({ b: 2, a: 1 }));
    expect(teamAssignmentDigest([1, 2])).not.toBe(teamAssignmentDigest([2, 1]));
  });

  it("keeps the prior disk checkpoint after a write failure and redacts filesystem details", async () => {
    const { store, directory, input } = await fixture();
    const failure = vi.spyOn(atomicFile, "writeJsonFileAtomic");
    try {
      await expect(
        store.run({
          ...input,
          launch: async (journal) => {
            await journal.admitted();
            failure.mockRejectedValueOnce(new Error("EACCES /private/secret-path"));
            await journal.created(0, "a");
            return result;
          },
        }),
      ).rejects.toThrow("AGENT_MULTITASK_DISPATCH_INVALID: Could not save");
      const record = await new TeamAssignmentStore(directory).get("parent", "request");
      expect(record).toMatchObject({ phase: "launching" });
      expect(record?.assignments[0].agentId).toBeUndefined();
    } finally {
      failure.mockRestore();
    }
  });
});
