import { expect, test, vi } from "vitest";
import { WORKSPACE_CLEANUP_ERROR_CODES } from "@getpaseo/protocol/workspace-cleanup";
import {
  createCleanupArchiveAdapter,
  type CanonicalCleanupArchive,
  type CleanupArchiveInspection,
  type CleanupArchiveRecordSnapshot,
} from "./archive-adapter.js";

const request = {
  workspaceId: "w-a",
  projectId: "p1",
  requestId: "remove-1:w-a",
  fingerprint: "f-reviewed",
};

function inspection(overrides: Partial<CleanupArchiveInspection> = {}): CleanupArchiveInspection {
  return {
    workspaceId: "w-a",
    projectId: "p1",
    fingerprint: "f-reviewed",
    blockers: [],
    ...overrides,
  };
}

function harness(
  canonical: CanonicalCleanupArchive,
  options?: {
    inspect?: () => Promise<CleanupArchiveInspection | null>;
    getRecord?: () => Promise<CleanupArchiveRecordSnapshot | null>;
  },
) {
  const inspect = vi.fn(options?.inspect ?? (async () => inspection()));
  const getRecord = vi.fn(
    options?.getRecord ??
      (async () => ({ projectId: "p1", archivedAt: "2026-10-20T12:00:00.000Z" })),
  );
  const archive = vi.fn(canonical);
  const adapter = createCleanupArchiveAdapter({
    archive,
    inspect,
    getRecord,
  });
  return { adapter, archive, inspect, getRecord };
}

const successCanonical: CanonicalCleanupArchive = async (input, hooks) => {
  await hooks.beforeEffect();
  hooks.assertCurrent();
  await hooks.onRecordArchived({
    workspaceId: input.workspaceId,
    projectId: input.projectId,
    archivedAt: "2026-10-20T12:00:00.000Z",
  });
  return {
    archivedWorkspaceIds: [input.workspaceId],
    archivedAt: "2026-10-20T12:00:00.000Z",
    diskReclaimed: true,
  };
};

test("requires the exact reviewed fingerprint at entry", async () => {
  const h = harness(successCanonical);
  const outcome = await h.adapter.archive({ ...request, fingerprint: "f-other" });
  expect(outcome).toEqual({
    status: "failed",
    code: WORKSPACE_CLEANUP_ERROR_CODES.STALE,
  });
  expect(h.archive).not.toHaveBeenCalled();
});

test("uses the confirmed record to allow teardown after the record is archived", async () => {
  let archived = false;
  const h = harness(
    async (input, hooks) => {
      await hooks.beforeEffect();
      await hooks.onRecordArchived({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        archivedAt: "2026-10-20T12:00:00.000Z",
      });
      archived = true;
      // The root normalizes this operation's exact archived row back to its
      // original identity/review facts, so stable facts remain comparable.
      await hooks.beforeEffect();
      hooks.assertCurrent();
      return {
        archivedWorkspaceIds: [input.workspaceId],
        archivedAt: "2026-10-20T12:00:00.000Z",
        diskReclaimed: true,
      };
    },
    {
      inspect: async () => inspection(),
      getRecord: async () => ({
        projectId: "p1",
        archivedAt: archived ? "2026-10-20T12:00:00.000Z" : null,
      }),
    },
  );

  const outcome = await h.adapter.archive(request);
  expect(outcome).toEqual({
    status: "archived",
    archivedAt: "2026-10-20T12:00:00.000Z",
    diskReclaimed: true,
  });
  // Entry plus one inspection before each of the two effects.
  expect(h.inspect).toHaveBeenCalledTimes(3);
});

test.each<{ label: string; change: Partial<CleanupArchiveInspection> }>([
  { label: "new HEAD", change: { fingerprint: "f-new-head" } },
  { label: "newly dirty files", change: { fingerprint: "f-dirty" } },
  { label: "new pin", change: { fingerprint: "f-pinned" } },
  { label: "new live blocker", change: { blockers: ["running-agent"] } },
])("post-commit $label fences teardown and prevents disk deletion", async ({ change }) => {
  let fresh = inspection();
  let deleted = false;
  const h = harness(
    async (input, hooks) => {
      await hooks.beforeEffect();
      await hooks.onRecordArchived({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        archivedAt: "2026-10-20T12:00:00.000Z",
      });
      fresh = inspection(change);
      await hooks.beforeEffect();
      hooks.assertCurrent();
      deleted = true;
      return {
        archivedWorkspaceIds: [input.workspaceId],
        archivedAt: "2026-10-20T12:00:00.000Z",
        diskReclaimed: true,
      };
    },
    {
      inspect: async () => fresh,
      getRecord: async () => ({
        projectId: "p1",
        archivedAt: "2026-10-20T12:00:00.000Z",
      }),
    },
  );

  const outcome = await h.adapter.archive(request);
  expect(outcome.status).toBe("refused");
  expect(deleted).toBe(false);
});

test("a live blocker discovered before the record commits is a sticky refusal", async () => {
  let fresh = inspection();
  const h = harness(
    async (input, hooks) => {
      await hooks.beforeEffect();
      fresh = inspection({ blockers: ["running-agent"] });
      await hooks.beforeEffect();
      await hooks.onRecordArchived({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        archivedAt: "2026-10-20T12:00:00.000Z",
      });
      return {
        archivedWorkspaceIds: [input.workspaceId],
        archivedAt: "2026-10-20T12:00:00.000Z",
        diskReclaimed: true,
      };
    },
    {
      inspect: async () => fresh,
      getRecord: async () => ({ projectId: "p1", archivedAt: null }),
    },
  );

  const outcome = await h.adapter.archive(request);
  expect(outcome).toEqual({
    status: "refused",
    code: WORKSPACE_CLEANUP_ERROR_CODES.PROTECTED,
    blockers: ["running-agent"],
  });
});

test("never claims success without this operation's durable notification", async () => {
  const h = harness(
    async (input) => ({
      archivedWorkspaceIds: [input.workspaceId],
      archivedAt: "2026-10-20T12:00:00.000Z",
      diskReclaimed: true,
    }),
    {
      getRecord: async () => ({
        projectId: "p1",
        archivedAt: "2026-10-20T12:00:00.000Z",
      }),
    },
  );
  const outcome = await h.adapter.archive(request);
  expect(outcome).toEqual({ status: "unknown" });
});

test("a lost response after the confirmed record is archived is reported as archived", async () => {
  const h = harness(
    async (input, hooks) => {
      await hooks.beforeEffect();
      await hooks.onRecordArchived({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        archivedAt: "2026-10-20T12:00:00.000Z",
      });
      throw new Error("transport closed");
    },
    {
      getRecord: async () => ({
        projectId: "p1",
        archivedAt: "2026-10-20T12:00:00.000Z",
      }),
    },
  );
  const outcome = await h.adapter.archive(request);
  expect(outcome).toEqual({
    status: "archived",
    archivedAt: "2026-10-20T12:00:00.000Z",
    diskReclaimed: false,
  });
});

test("a lost response without proof is unknown, not failed or removed", async () => {
  const h = harness(
    async () => {
      throw new Error("socket closed");
    },
    { getRecord: async () => ({ projectId: "p1", archivedAt: null }) },
  );
  expect(await h.adapter.archive(request)).toEqual({ status: "unknown" });
});

test("a command success without the persisted record is unknown", async () => {
  const h = harness(successCanonical, {
    getRecord: async () => ({ projectId: "p1", archivedAt: null }),
  });
  expect(await h.adapter.archive(request)).toEqual({ status: "unknown" });
});

test("another record reported by the canonical owner is refused", async () => {
  const h = harness(async (input, hooks) => {
    await hooks.beforeEffect();
    await hooks.onRecordArchived({
      workspaceId: "w-other",
      projectId: input.projectId,
      archivedAt: "2026-10-20T12:00:00.000Z",
    });
    return {
      archivedWorkspaceIds: [input.workspaceId],
      archivedAt: "2026-10-20T12:00:00.000Z",
      diskReclaimed: false,
    };
  });
  const outcome = await h.adapter.archive(request);
  expect(outcome.status).toBe("refused");
});

test("extra archived ids are not claimed as this operation's success", async () => {
  const h = harness(async (input, hooks) => {
    await hooks.beforeEffect();
    await hooks.onRecordArchived({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      archivedAt: "2026-10-20T12:00:00.000Z",
    });
    return {
      archivedWorkspaceIds: [input.workspaceId, "w-other"],
      archivedAt: "2026-10-20T12:00:00.000Z",
      diskReclaimed: true,
    };
  });
  expect(await h.adapter.archive(request)).toEqual({ status: "unknown" });
});
