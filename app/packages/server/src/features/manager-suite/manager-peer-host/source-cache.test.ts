import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ManagerTaskSchema,
  type ManagerSelectedSource,
  type ManagerSourceEvidence,
} from "@getpaseo/protocol/manager";
import { ManagerPeerBindingSchema } from "@getpaseo/protocol/manager-peer";
import { managerPeerDigest } from "../manager-peer/index.js";
import { managerDeliverableId } from "../manager-host/index.js";
import { ManagerPeerLinksStore } from "./links-store.js";
import {
  assertManagerPeerSourceCapture,
  assertManagerPeerOutputAllocation,
  assertManagerPeerOutputCapture,
  assertManagerPeerOutputMetadata,
  managerPeerOutputCacheKey,
} from "./source-cache.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const source: ManagerSelectedSource = {
  kind: "local",
  id: "selected",
  title: "Notes",
  hostId: "target",
  projectId: "project",
  workspaceId: "workspace",
  path: "notes.md",
  format: "md",
  selectionRevision: 1,
};
const evidence: ManagerSourceEvidence = {
  sourceId: source.id,
  hostId: source.hostId,
  projectId: source.projectId,
  workspaceId: source.workspaceId,
  selectionRevision: 1,
  manifestRevision: 1,
  availability: "available",
  revisionKind: "file",
  revision: "revision-1",
  digest: managerPeerDigest("notes"),
  limited: false,
  passages: [{ locator: "line 1", text: "Approved notes" }],
};
const ref = { hostId: "target", projectId: "project", workspaceId: "workspace", path: "report.md" };
function task(id = "task") {
  return ManagerTaskSchema.parse({
    id,
    revision: 1,
    managerId: "manager",
    request: "Write report",
    outcome: "Saved report",
    state: "working",
    resultRevision: 1,
    deliverables: [],
    createdAt: "2026-10-13T12:00:00.000Z",
    updatedAt: "2026-10-13T12:00:00.000Z",
    proposal: {
      revision: 1,
      digest: managerPeerDigest(id),
      title: "Report",
      outcome: "Saved report",
      teamId: "team",
      teamName: "Report team",
      teamPurpose: "Report",
      manifestRevision: 1,
      projects: [
        {
          hostId: ref.hostId,
          projectId: ref.projectId,
          workspaceId: ref.workspaceId,
          name: "Project",
          hostName: "Computer",
        },
      ],
      sources: [source],
      sourceEvidence: [evidence],
      steps: [
        {
          id: "write",
          specialistId: "writer",
          title: "Write",
          objective: "Write report",
          hostId: ref.hostId,
          projectId: ref.projectId,
          workspaceId: ref.workspaceId,
          resource: { provider: "claude", model: "test" },
          dependencyIds: [],
          dependencyFailure: "block",
          expectedOutputs: [ref.path],
          completionCriteria: ["Saved"],
        },
      ],
      reviewer: {
        hostId: ref.hostId,
        projectId: ref.projectId,
        workspaceId: ref.workspaceId,
        specialistId: "reviewer",
        role: "Reviewer",
        resource: { provider: "claude", model: "test" },
        criteria: ["Actual content"],
      },
      output: ref,
      limits: { maxConcurrentWorkers: 1, runningSeconds: null, reportedCostUsd: null },
    },
  });
}
function binding(grantId = "grant", taskId = "task") {
  return ManagerPeerBindingSchema.parse({
    version: 1,
    grantId,
    generation: 1,
    sourceHostId: "source",
    sourcePin: Buffer.alloc(32, 1).toString("base64"),
    targetHostId: "target",
    targetPin: Buffer.alloc(32, 2).toString("base64"),
    sourceTaskId: taskId,
    sourceManagerId: "manager",
    proposalRevision: 1,
    proposalDigest: managerPeerDigest(taskId),
    envelopeDigest: managerPeerDigest("envelope"),
    resourcesDigest: managerPeerDigest("resources"),
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
    targetTaskId: `target-${taskId}`,
  });
}

const disposals: Array<() => void> = [];
afterEach(() => {
  for (const dispose of disposals.splice(0).toReversed()) dispose();
});
describe("Exact approved peer context cache", () => {
  it("denies a different task or changed output descriptor while retaining its current task control", () => {
    const approved = task();
    const output = {
      ...ref,
      id: managerDeliverableId(approved.id, ref),
      agentId: "writer-agent",
      title: "Report",
      mimeType: "text/markdown",
      revision: "file-revision",
      digest: managerPeerDigest("saved report"),
      sizeBytes: 12,
      availability: "available" as const,
    };
    const current = vi.fn();
    const captured = {
      binding: binding(),
      deliverables: [{ ...output, id: managerDeliverableId(binding().targetTaskId, ref) }],
      assertCurrent: current,
    };
    expect(() => assertManagerPeerOutputMetadata(task("other"), output, captured)).toThrow();
    expect(() =>
      assertManagerPeerOutputMetadata(approved, { ...output, agentId: "other-agent" }, captured),
    ).toThrow();
    expect(() =>
      assertManagerPeerOutputMetadata(
        approved,
        { ...output, digest: managerPeerDigest("old bytes") },
        captured,
      ),
    ).toThrow();
    expect(current).not.toHaveBeenCalled();
    assertManagerPeerOutputMetadata(approved, output, captured);
    expect(current).toHaveBeenCalledOnce();
    current.mockImplementation(() => {
      throw new Error("withdrawn native receipt");
    });
    expect(() => assertManagerPeerOutputMetadata(approved, output, captured)).toThrow(
      "withdrawn native receipt",
    );
  });
  it("rejects old task passages against a fresh same-ID source capture, retaining the fresh task control", () => {
    const nextSource = { ...source, selectionRevision: 2 };
    const nextEvidence = {
      ...evidence,
      selectionRevision: 2,
      manifestRevision: 2,
      revision: "revision-2",
      passages: [{ locator: "line 1", text: "New selection" }],
    };
    const current = vi.fn();
    const captured = {
      evidence: nextEvidence,
      sourceDigest: managerPeerDigest(nextSource),
      assertCurrent: current,
    };
    expect(() => assertManagerPeerSourceCapture(source, evidence, captured)).toThrow();
    expect(current).not.toHaveBeenCalled();
    assertManagerPeerSourceCapture(nextSource, nextEvidence, captured);
    expect(current).toHaveBeenCalledOnce();
  });
  it("binds passages and provenance even when the descriptor is unchanged; read time does not change identity", () => {
    const current = vi.fn();
    const captured = { evidence, sourceDigest: managerPeerDigest(source), assertCurrent: current };
    expect(() =>
      assertManagerPeerSourceCapture(
        source,
        { ...evidence, passages: [{ locator: "line 1", text: "Fabricated" }] },
        captured,
      ),
    ).toThrow();
    assertManagerPeerSourceCapture(
      source,
      { ...evidence, readAt: "2026-10-13T13:00:00.000Z" },
      captured,
    );
    expect(current).toHaveBeenCalledOnce();
  });
  it("isolates actual output cache identity by task, proposal and full placement", () => {
    const approved = task();
    const key = managerPeerOutputCacheKey(approved, ref);
    expect(managerPeerOutputCacheKey(task("other"), ref)).not.toBe(key);
    expect(
      managerPeerOutputCacheKey(
        { ...approved, proposal: { ...approved.proposal, digest: managerPeerDigest("edited") } },
        ref,
      ),
    ).not.toBe(key);
    expect(managerPeerOutputCacheKey(approved, { ...ref, projectId: "other" })).not.toBe(key);
    assertManagerPeerOutputAllocation(approved, ref);
    expect(() => assertManagerPeerOutputAllocation(undefined, ref)).toThrow();
    expect(() =>
      assertManagerPeerOutputAllocation(approved, { ...ref, path: "private.md" }),
    ).toThrow();
  });
  it("requires the captured native grant and repeats the live guard for output snapshots", () => {
    let allowed = true;
    const live = () => {
      if (!allowed) throw new Error("Revoked");
    };
    const captured = {
      bytes: new Uint8Array([1, 2]),
      revision: "actual",
      binding: binding(),
      assertCurrent: live,
    };
    expect(assertManagerPeerOutputCapture(captured, binding(), 2)).toBe(captured);
    expect(() => assertManagerPeerOutputCapture(captured, binding("other"), 2)).toThrow();
    expect(() => assertManagerPeerOutputCapture(captured, binding(), 1)).toThrow();
    allowed = false;
    expect(() => assertManagerPeerOutputCapture(captured, binding(), 2)).toThrow("Revoked");
  });
  it("persists exact grant withdrawal without retiring another approved task on the same target", () => {
    const directory = createTempDirSync("amble-peer-cache-", { cleanup: "manual" });
    const absolute = path.resolve(directory);
    if (
      path.dirname(absolute) !== path.resolve(os.tmpdir()) ||
      !path.basename(absolute).startsWith("amble-peer-cache-")
    )
      throw new Error("Unsafe test directory");
    disposals.push(() => removeTempDirSync(absolute));
    const file = path.join(absolute, "links.sqlite");
    let store = new ManagerPeerLinksStore(file, "source", binding().sourcePin);
    disposals.push(() => store.close());
    const route = {
      offer: {
        kind: "amble-owner-lan-v1" as const,
        serverId: "target",
        daemonPublicKeyB64: binding().targetPin,
        endpoint: { address: "192.168.1.20", port: 12345 },
      },
    };
    store.saveLink(binding("grant-a", "task-a"), route);
    store.saveLink(binding("grant-b", "task-b"), route);
    const listener = vi.fn();
    store.subscribe(listener);
    store.withdrawGrant("grant-a");
    expect(listener).toHaveBeenCalledExactlyOnceWith("task-a");
    expect(store.get("grant-b")?.state).toBe("active");
    store.close();
    store = new ManagerPeerLinksStore(file, "source", binding().sourcePin);
    expect(store.get("grant-a")?.state).toBe("withdrawn");
    expect(store.get("grant-b")?.state).toBe("active");
    expect(() => store.saveLink(binding("grant-a", "task-a"), route)).toThrow();
  });
});
