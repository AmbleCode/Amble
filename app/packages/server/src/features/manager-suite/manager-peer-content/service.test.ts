import { createHash } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { utils, write } from "xlsx";
import {
  ManagerDeliverableSchema,
  ManagerTaskSchema,
  type ManagerDeliverable,
} from "@getpaseo/protocol/manager";
import { createManagerReviewService } from "../manager-review/index.js";
import {
  ManagerPeerBindingSchema,
  ManagerPeerEnrollmentSchema,
  MANAGER_PEER_OUTPUT_CHUNK_BYTES,
  MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES,
  type ManagerPeerEvidence,
  type ManagerPeerResult,
} from "@getpaseo/protocol/manager-peer";
import {
  ManagerPeerError,
  managerPeerDigest,
  managerPeerEnvelopeDigest,
  managerPeerResourcesDigest,
  type ManagerPeerGrant,
} from "../manager-peer/index.js";
import {
  readExplorerFileBytes,
  readExplorerFileSnapshotSync,
  assertDeveloperWorkspaceFileAccess,
  assertDeveloperWorkspaceFileAccessSync,
} from "../../../server/file-explorer/index.js";
import {
  createManagerPeerContent,
  createManagerPeerOutputReader,
  type ManagerPeerContentPorts,
  type ManagerPeerOutputReaderPorts,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanup: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const dispose of cleanup.splice(0).toReversed()) await dispose();
});
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const denied = () => {
  throw new ManagerPeerError("MANAGER_PEER_ACCESS_DENIED");
};
function grantFor(project: string, filename: string): ManagerPeerGrant {
  const location = { hostId: "target", projectId: project, workspaceId: `workspace-${project}` };
  const enrollment = ManagerPeerEnrollmentSchema.parse({
    version: 1,
    sourceHostId: "source",
    sourcePin: Buffer.alloc(32, 1).toString("base64"),
    targetHostId: "target",
    targetPin: Buffer.alloc(32, 2).toString("base64"),
    targetProjectId: project,
    targetWorkspaceId: location.workspaceId,
    task: {
      id: `source-task-${project}`,
      managerId: "manager",
      request: "Read actual saved report",
      outcome: "Saved report",
      approved: {
        proposalRevision: 1,
        proposalDigest: "a".repeat(64),
        approvedAt: "2026-10-13T00:00:00.000Z",
        requestId: "native-human-approval",
      },
      proposal: {
        revision: 1,
        digest: "a".repeat(64),
        title: "Saved report",
        outcome: "Saved report",
        projects: [{ ...location, name: project, hostName: "Target" }],
        teamId: "team",
        teamName: "Reports",
        teamPurpose: "Reports",
        sources: [],
        sourceEvidence: [],
        manifestRevision: 1,
        steps: [
          {
            ...location,
            id: "step",
            specialistId: "writer",
            title: "Save report",
            objective: "Save report",
            resource: { provider: "codex", model: "gpt-6.1-sol" },
            dependencyIds: [],
            dependencyFailure: "block",
            expectedOutputs: [filename],
            completionCriteria: ["Actual bytes"],
          },
        ],
        reviewer: {
          ...location,
          specialistId: "reviewer",
          role: "Reviewer",
          resource: { provider: "codex", model: "gpt-6.1-sol" },
          criteria: ["Stored content"],
        },
        limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
        output: { ...location, path: filename },
      },
    },
  });
  const binding = ManagerPeerBindingSchema.parse({
    version: 1,
    grantId: `grant-${project}`,
    generation: 1,
    sourceHostId: enrollment.sourceHostId,
    sourcePin: enrollment.sourcePin,
    targetHostId: enrollment.targetHostId,
    targetPin: enrollment.targetPin,
    sourceTaskId: enrollment.task.id,
    sourceManagerId: enrollment.task.managerId,
    proposalRevision: 1,
    proposalDigest: "a".repeat(64),
    envelopeDigest: managerPeerEnvelopeDigest(enrollment),
    resourcesDigest: managerPeerResourcesDigest(enrollment),
    targetProjectId: project,
    targetWorkspaceId: location.workspaceId,
    targetTaskId: `actual-core-task-${project}`,
  });
  return {
    binding,
    enrollment,
    state: "active",
    receipt: {
      sourceIssuer: { principalId: "source-human", generation: "source-1" },
      targetPrincipal: { principalId: "target-pair", generation: "target-1" },
    },
  };
}
async function fixture(
  bytes = Uint8Array.from({ length: 1048576 + 37 }, (_, index) => index % 251),
  project = "a",
  options: { developer?: boolean; filename?: string } = {},
) {
  const directory = await createTempDir("amble-manager-content-", { cleanup: "manual" });
  cleanup.push(async () => {
    const resolved = path.resolve(directory);
    if (
      path.dirname(resolved) !== path.resolve(tmpdir()) ||
      !path.basename(resolved).startsWith("amble-manager-content-")
    )
      throw new Error("Unexpected cleanup target");
    await removeTempDir(resolved);
  });
  const filename = options.filename ?? "report.txt";
  const file = path.join(directory, filename);
  await writeFile(file, bytes);
  const grant = grantFor(project, filename);
  const initial = await readExplorerFileBytes({
    root: directory,
    relativePath: filename,
    maxBytes: MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES,
  });
  const output = ManagerDeliverableSchema.parse({
    id: "report",
    name: "Report",
    mimeType: "application/octet-stream",
    hostId: "target",
    projectId: project,
    workspaceId: `workspace-${project}`,
    agentId: "producer",
    path: filename,
    fileReference: "native-file-reference",
    revision: initial.revision,
    digest: sha(bytes),
    sizeBytes: bytes.length,
    availability: "available",
  });
  let selected: ManagerDeliverable[] = [output];
  let targetAllowed = true,
    sourceAllowed = true,
    associated = true,
    online = true;
  const targetAuthority = {
    assertCurrent() {
      if (!targetAllowed) denied();
    },
  };
  const peerAuthority = {
    grant,
    requestId: "native-request",
    reservationId: "native-reservation",
    assertCurrent() {
      if (!sourceAllowed || !associated || !online || grant.state !== "active") denied();
    },
  };
  const scope = () => {
    targetAuthority.assertCurrent();
    peerAuthority.assertCurrent();
  };
  const input = (actual: ManagerDeliverable) => ({ root: directory, relativePath: actual.path });
  const ports: ManagerPeerContentPorts<typeof targetAuthority> = {
    lookup: vi.fn(async () => structuredClone(selected)),
    readFile: vi.fn(async (actual, _authority, maxBytes, readOptions) => {
      scope();
      if (readOptions.signal?.aborted) denied();
      if (options.developer) await assertDeveloperWorkspaceFileAccess(input(actual));
      scope();
      const value = await readExplorerFileBytes({ ...input(actual), maxBytes });
      scope();
      if (readOptions.signal?.aborted) denied();
      return value;
    }),
    snapshotFile: vi.fn((actual, _authority, maxBytes) => {
      scope();
      if (options.developer) assertDeveloperWorkspaceFileAccessSync(input(actual));
      const value = readExplorerFileSnapshotSync(input(actual), maxBytes);
      if (options.developer) assertDeveloperWorkspaceFileAccessSync(input(actual));
      scope();
      return value;
    }),
    assertDeliverableCurrent: vi.fn((_grant, actual) => {
      scope();
      const current = selected.find((item) => item.id === actual.id);
      if (!current || managerPeerDigest(current) !== managerPeerDigest(actual)) denied();
    }),
  };
  const target = createManagerPeerContent(ports);
  cleanup.push(async () => {
    target.close();
    await target.settled();
  });
  const requests: Array<{ id: string; offset: number }> = [];
  const sourcePorts: ManagerPeerOutputReaderPorts = {
    assertBindingCurrent: () => scope(),
    request: vi.fn(async (_binding, id, payload, readOptions) => {
      requests.push({ id, offset: payload.offset });
      const response = await target.readChunk(
        grant,
        payload,
        targetAuthority,
        peerAuthority,
        readOptions,
      );
      const result: ManagerPeerResult = {
        version: 1,
        grantId: grant.binding.grantId,
        generation: grant.binding.generation,
        requestId: id,
        operation: "outputBytes",
        targetTaskId: grant.binding.targetTaskId,
        reservationId: `native:${requests.length}`,
        state: "completed",
        evidence: response.evidence,
      };
      return { result, assertCurrent: response.assertCurrent };
    }),
  };
  const source = createManagerPeerOutputReader(sourcePorts);
  cleanup.push(async () => {
    source.close();
    await source.settled();
  });
  return {
    bytes,
    file,
    grant,
    output,
    ports,
    targetAuthority,
    peerAuthority,
    target,
    source,
    sourcePorts,
    requests,
    setSelected(values: ManagerDeliverable[]) {
      selected = values;
    },
    revokeTarget() {
      targetAllowed = false;
    },
    revokeSource() {
      sourceAllowed = false;
    },
    changeAssociation() {
      associated = false;
    },
    disconnect() {
      online = false;
    },
  };
}
async function observationFixture() {
  const f = await fixture(new Uint8Array([1, 2, 3]));
  let sourceMoved = false;
  const capture = vi.fn();
  const request = f.sourcePorts.request;
  const source = createManagerPeerOutputReader({
    ...f.sourcePorts,
    assertBindingCurrent(binding) {
      f.sourcePorts.assertBindingCurrent(binding);
      if (sourceMoved) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    },
    async request(...args) {
      const received = await request(...args);
      return { ...received, assertObservationCurrent: received.assertCurrent };
    },
    captureObservation: capture,
  });
  cleanup.push(async () => {
    source.close();
    await source.settled();
  });
  return {
    ...f,
    source,
    capture,
    moveSource() {
      sourceMoved = true;
    },
  };
}

describe("actual task-bound Manager output snapshots", () => {
  it("preserves actual Developer text bounds alongside Owner byte reads", async () => {
    const allowed = await fixture(new Uint8Array([1, 2]), "a", { developer: true });
    expect(
      (await allowed.source.read(allowed.grant.binding, allowed.output, { requestId: "dev-small" }))
        .bytes,
    ).toEqual(new Uint8Array([1, 2]));
    const large = await fixture(new Uint8Array(128 * 1024 + 1), "a", { developer: true });
    await expect(
      large.source.read(large.grant.binding, large.output, { requestId: "dev-large" }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it("passes actual saved workbook bytes through peer chunks into the unchanged review content decoder", async () => {
    const book = utils.book_new();
    utils.book_append_sheet(
      book,
      utils.aoa_to_sheet([
        ["Year", "Saved value"],
        [2024, 210],
        [2025, 320],
      ]),
      "Annual",
    );
    const bytes = new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
    const f = await fixture(bytes, "a", { developer: true, filename: "report.xlsx" });
    const now = "2026-10-13T00:00:00.000Z";
    const task = ManagerTaskSchema.parse({
      ...f.grant.enrollment.task,
      revision: 3,
      state: "in_review",
      resultRevision: 1,
      deliverables: [f.output],
      createdAt: now,
      updatedAt: now,
    });
    let assertSnapshot: (() => void) | undefined;
    const review = createManagerReviewService({
      async readDeliverable(actual) {
        const value = await f.source.read(f.grant.binding, actual, {
          requestId: "actual-content-inspection",
        });
        assertSnapshot = value.assertCurrent;
        return value;
      },
      async revalidateSources() {
        return [];
      },
      async inspectAgent() {
        return undefined;
      },
      async readReviewEvidence() {
        return undefined;
      },
      assertEvidenceCurrent() {
        if (!assertSnapshot) denied();
        assertSnapshot!();
      },
      assertInspectionCurrent() {
        if (!assertSnapshot) denied();
        assertSnapshot!();
      },
    });
    cleanup.push(async () => {
      review.close();
      await review.settled();
    });
    const prepared = await review.prepareReview(task, "peer-review-attempt", {
      assertCurrent: f.peerAuthority.assertCurrent,
      async recheck() {
        f.peerAuthority.assertCurrent();
      },
    });
    expect(prepared.inspectionReceipt.taskId).toBe(f.grant.binding.sourceTaskId);
    expect(prepared.inspectionReceipt.outputs[0]!.deliverable.digest).toBe(sha(bytes));
    expect(
      prepared.inspectionReceipt.outputs[0]!.passages.map((item) => item.text).join("\n"),
    ).toContain("320");
    expect(prepared.inspectionReceipt.outputs[0]!.passages[2]!.locator).toBe(
      'sheet "Annual" range A3:B3',
    );
    expect(prepared.objective).toContain("range A3:B3");
    expect(prepared.inspectionReceipt.outputs[0]!.limitations).toContain(
      "stored-values-no-recalculation",
    );
    expect(prepared.inspectionReceipt.outputs[0]!.limited).toBe(false);
    f.revokeTarget();
    await expect(
      review.prepareReview(task, "revoked-attempt", {
        assertCurrent: f.peerAuthority.assertCurrent,
        async recheck() {
          f.peerAuthority.assertCurrent();
        },
      }),
    ).rejects.toThrow();
  });
  it("delivers exact actual gateway bytes in serial bounded chunks and a fresh EOF snapshot", async () => {
    const f = await fixture();
    const value = await f.source.read(f.grant.binding, f.output, {
      requestId: "source-inspection",
    });
    expect(value.bytes).toEqual(f.bytes);
    expect(value.revision).toBe(f.output.revision);
    value.assertCurrent();
    expect(f.requests.map((item) => item.offset)).toEqual([0, 524288, 1048576, f.bytes.length]);
    expect(new Set(f.requests.map((item) => item.id)).size).toBe(4);
    expect(f.ports.readFile).toHaveBeenCalledTimes(4);
    expect(f.ports.readFile).toHaveBeenCalledWith(
      expect.objectContaining({ id: "report", fileReference: "native-file-reference" }),
      f.targetAuthority,
      MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });
  it("reads empty actual files with canonical empty chunks and EOF", async () => {
    const f = await fixture(new Uint8Array());
    const value = await f.source.read(f.grant.binding, f.output, { requestId: "empty" });
    expect(value.bytes.length).toBe(0);
    value.assertCurrent();
    expect(f.requests.map((item) => item.offset)).toEqual([0, 0]);
  });
  it("rejects an unassociated ID before any file read", async () => {
    const f = await fixture();
    await expect(
      f.target.readChunk(
        f.grant,
        { operation: "outputBytes", deliverableId: "foreign", offset: 0, maxBytes: 1 },
        f.targetAuthority,
        f.peerAuthority,
      ),
    ).rejects.toThrow("MANAGER_PEER_ACCESS_DENIED");
    expect(f.ports.lookup).toHaveBeenCalledOnce();
    expect(f.ports.readFile).not.toHaveBeenCalled();
    expect(f.ports.snapshotFile).not.toHaveBeenCalled();
  });
  it.each(["foreign-placement", "unapproved-path", "unsupported", "oversize", "duplicate-id"])(
    "denies %s native descriptors before file reads",
    async (change) => {
      const f = await fixture();
      const output = { ...f.output };
      if (change === "foreign-placement") output.projectId = "outside";
      if (change === "unapproved-path") output.path = "secret.bin";
      if (change === "unsupported") output.availability = "unsupported";
      if (change === "oversize") output.sizeBytes = MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES + 1;
      f.setSelected(change === "duplicate-id" ? [output, output] : [output]);
      await expect(
        f.target.readChunk(
          f.grant,
          { operation: "outputBytes", deliverableId: "report", offset: 0, maxBytes: 1 },
          f.targetAuthority,
          f.peerAuthority,
        ),
      ).rejects.toBeInstanceOf(ManagerPeerError);
      expect(f.ports.readFile).not.toHaveBeenCalled();
    },
  );
  it("rejects >32 MiB at the actual gateway rather than returning a cropped file", async () => {
    const f = await fixture(new Uint8Array(1));
    await writeFile(f.file, new Uint8Array(MANAGER_PEER_OUTPUT_SNAPSHOT_BYTES + 1));
    await expect(
      f.target.readChunk(
        f.grant,
        { operation: "outputBytes", deliverableId: "report", offset: 0, maxBytes: 1 },
        f.targetAuthority,
        f.peerAuthority,
      ),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it("denies actual file mutation between chunks and on retained final guards", async () => {
    const f = await fixture();
    const request = f.sourcePorts.request;
    f.sourcePorts.request = async (...args) => {
      if (args[2].offset > 0) await writeFile(f.file, new Uint8Array(f.bytes.length).fill(7));
      return request(...args);
    };
    await expect(
      f.source.read(f.grant.binding, f.output, { requestId: "mutation" }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
    expect(f.requests).toHaveLength(2);
    const g = await fixture(new Uint8Array([1, 2, 3]));
    const value = await g.source.read(g.grant.binding, g.output, { requestId: "guard" });
    await writeFile(g.file, new Uint8Array([4, 5, 6]));
    expect(() => value.assertCurrent()).toThrow();
  });
  it("checks native descriptor removal and source/target revocation during lookup awaits", async () => {
    for (const effect of ["target", "source", "association", "removed"] as const) {
      const f = await fixture(new Uint8Array([1]));
      f.ports.lookup = async () => {
        if (effect === "target") f.revokeTarget();
        if (effect === "source") f.revokeSource();
        if (effect === "association") f.changeAssociation();
        if (effect === "removed") f.setSelected([]);
        return [f.output];
      };
      await expect(
        f.target.readChunk(
          f.grant,
          { operation: "outputBytes", deliverableId: "report", offset: 0, maxBytes: 1 },
          f.targetAuthority,
          f.peerAuthority,
        ),
      ).rejects.toBeInstanceOf(ManagerPeerError);
      expect(f.ports.readFile).not.toHaveBeenCalled();
    }
  });
  it("checks the final synchronous native association fence after the actual file snapshot", async () => {
    const f = await fixture(new Uint8Array([1]));
    const snapshot = f.ports.snapshotFile;
    f.ports.snapshotFile = (...args) => {
      const value = snapshot(...args);
      f.changeAssociation();
      return value;
    };
    await expect(
      f.target.readChunk(
        f.grant,
        { operation: "outputBytes", deliverableId: "report", offset: 0, maxBytes: 1 },
        f.targetAuthority,
        f.peerAuthority,
      ),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it("retains unaffected B while A is revoked and denies disconnected retained snapshots", async () => {
    const a = await fixture(new Uint8Array([1]), "a"),
      b = await fixture(new Uint8Array([2]), "b");
    a.revokeSource();
    await expect(
      a.source.read(a.grant.binding, a.output, { requestId: "a" }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
    const value = await b.source.read(b.grant.binding, b.output, { requestId: "b" });
    expect(value.bytes).toEqual(new Uint8Array([2]));
    b.disconnect();
    expect(() => value.assertCurrent()).toThrow();
  });
  it("owns close/cancellation and invalidates retained snapshots", async () => {
    const f = await fixture(new Uint8Array([1]));
    const value = await f.source.read(f.grant.binding, f.output, { requestId: "close" });
    f.source.close();
    expect(() => value.assertCurrent()).toThrow();
    await expect(
      f.source.read(f.grant.binding, f.output, { requestId: "closed" }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
    const g = await fixture(new Uint8Array([2]));
    const controller = new AbortController();
    const read = g.ports.readFile;
    g.ports.readFile = async (...args) => {
      const file = await read(...args);
      controller.abort();
      return file;
    };
    await expect(
      g.source.read(g.grant.binding, g.output, { requestId: "abort", signal: controller.signal }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
    const h = await fixture(new Uint8Array([3]));
    h.ports.lookup = async () => {
      h.target.close();
      return [h.output];
    };
    await expect(
      h.target.readChunk(
        h.grant,
        { operation: "outputBytes", deliverableId: "report", offset: 0, maxBytes: 1 },
        h.targetAuthority,
        h.peerAuthority,
      ),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it.each([
    "offset",
    "digest",
    "revision",
    "size",
    "base64",
    "eof",
    "id",
    "over-chunk",
    "missing",
    "request",
    "grant",
    "generation",
    "task",
    "uncertain",
  ])("denies %s response drift from the admitted request", async (change) => {
    const f = await fixture(new Uint8Array([1, 2, 3]));
    const request = f.sourcePorts.request;
    f.sourcePorts.request = async (...args) => {
      const response = await request(...args);
      const result = structuredClone(response.result);
      const evidence = result.evidence as Extract<ManagerPeerEvidence, { kind: "bytes" }>;
      if (change === "offset") evidence.offset++;
      if (change === "digest") evidence.digest = "f".repeat(64);
      if (change === "revision") evidence.revision = "changed";
      if (change === "size") evidence.totalBytes++;
      if (change === "base64") evidence.bytesBase64 = "AQI=".slice(0, -1) + "==";
      if (change === "eof") evidence.eof = false;
      if (change === "id") evidence.deliverableId = "foreign";
      if (change === "over-chunk")
        evidence.bytesBase64 = Buffer.alloc(MANAGER_PEER_OUTPUT_CHUNK_BYTES + 1).toString("base64");
      if (change === "missing") evidence.availability = "missing";
      if (change === "request") result.requestId = "foreign";
      if (change === "grant") result.grantId = "foreign";
      if (change === "generation") result.generation++;
      if (change === "task") result.targetTaskId = "foreign";
      if (change === "uncertain") {
        result.state = "uncertain";
        delete result.evidence;
      }
      return { ...response, result };
    };
    await expect(
      f.source.read(f.grant.binding, f.output, { requestId: change }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it("recomputes full assembled SHA rather than trusting repeated metadata", async () => {
    const f = await fixture(new Uint8Array([1, 2, 3]));
    const request = f.sourcePorts.request;
    f.sourcePorts.request = async (...args) => {
      const value = await request(...args);
      if (value.result.evidence?.kind === "bytes")
        value.result.evidence.bytesBase64 = Buffer.from([3, 2, 1]).toString("base64");
      return value;
    };
    await expect(
      f.source.read(f.grant.binding, f.output, { requestId: "metadata-echo" }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it("requires the actual fresh terminal snapshot and current receipt after the last await", async () => {
    const f = await fixture(new Uint8Array([1, 2, 3]));
    const request = f.sourcePorts.request;
    f.sourcePorts.request = async (...args) => {
      if (args[2].offset === f.bytes.length) await writeFile(f.file, new Uint8Array([3, 2, 1]));
      return request(...args);
    };
    await expect(
      f.source.read(f.grant.binding, f.output, { requestId: "terminal-mutation" }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
    expect(f.requests).toHaveLength(2);
    const g = await fixture(new Uint8Array([1]));
    const original = g.sourcePorts.request;
    g.sourcePorts.request = async (...args) => {
      const value = await original(...args);
      if (args[2].offset === g.bytes.length) g.revokeSource();
      return value;
    };
    await expect(
      g.source.read(g.grant.binding, g.output, { requestId: "terminal-revoke" }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it("refuses a missing authenticated receipt guard", async () => {
    const f = await fixture(new Uint8Array([1]));
    const request = f.sourcePorts.request;
    f.sourcePorts.request = async (...args) => {
      const value = await request(...args);
      delete (value as Partial<typeof value>).assertCurrent;
      return value;
    };
    await expect(
      f.source.read(f.grant.binding, f.output, { requestId: "unguarded" }),
    ).rejects.toThrow("MANAGER_PEER_UNAVAILABLE");
  });
  it("rejects noncanonical base64 pad bits even when decoded bytes and metadata match", async () => {
    const f = await fixture(new Uint8Array([1]));
    const request = f.sourcePorts.request;
    f.sourcePorts.request = async (...args) => {
      const value = await request(...args);
      if (value.result.evidence?.kind === "bytes" && args[2].offset === 0)
        value.result.evidence.bytesBase64 = "AR==";
      return value;
    };
    expect(Buffer.from("AR==", "base64")).toEqual(Buffer.from([1]));
    await expect(
      f.source.read(f.grant.binding, f.output, { requestId: "pad-bits" }),
    ).rejects.toBeInstanceOf(ManagerPeerError);
  });
  it("privately registers only the validated EOF component and keeps ordinary Source admission", async () => {
    const f = await observationFixture();
    const snapshot = await f.source.read(f.grant.binding, f.output, { requestId: "phase-eof" });
    expect(f.capture).toHaveBeenCalledTimes(1);
    const [actual, native] = f.capture.mock.calls[0]!;
    expect(actual).toBe(snapshot);
    expect(Object.keys(snapshot).sort()).toEqual(["assertCurrent", "bytes", "revision"]);
    f.moveSource();
    expect(() => snapshot.assertCurrent()).toThrow();
    expect(() => native()).not.toThrow();
    await writeFile(f.file, new Uint8Array([3, 2, 1]));
    expect(() => native()).toThrow();
  });
  it("retains native grant and reader disposal fences on the registered EOF component", async () => {
    const f = await observationFixture();
    await f.source.read(f.grant.binding, f.output, { requestId: "phase-revoke" });
    const native = f.capture.mock.calls[0]![1];
    f.revokeTarget();
    expect(() => native()).toThrow();
    const other = await observationFixture();
    await other.source.read(other.grant.binding, other.output, { requestId: "phase-close" });
    other.source.close();
    expect(() => other.capture.mock.calls[0]![1]()).toThrow();
  });
  it("does not register a component when the original native response has none", async () => {
    const f = await fixture(new Uint8Array([1]));
    const capture = vi.fn();
    const source = createManagerPeerOutputReader({ ...f.sourcePorts, captureObservation: capture });
    cleanup.push(async () => {
      source.close();
      await source.settled();
    });
    const snapshot = await source.read(f.grant.binding, f.output, { requestId: "legacy-eof" });
    snapshot.assertCurrent();
    expect(capture).not.toHaveBeenCalled();
  });
  it("does not register partial or invalid EOF evidence", async () => {
    const f = await fixture(new Uint8Array([1]));
    const capture = vi.fn();
    const request = f.sourcePorts.request;
    const source = createManagerPeerOutputReader({
      ...f.sourcePorts,
      async request(...args) {
        const received = await request(...args);
        if (args[2].offset === f.output.sizeBytes && received.result.evidence?.kind === "bytes")
          received.result.evidence.bytesBase64 = "AQ==";
        return { ...received, assertObservationCurrent: received.assertCurrent };
      },
      captureObservation: capture,
    });
    cleanup.push(async () => {
      source.close();
      await source.settled();
    });
    await expect(
      source.read(f.grant.binding, f.output, { requestId: "invalid-eof" }),
    ).rejects.toThrow();
    expect(capture).not.toHaveBeenCalled();
  });
  it("sanitizes native file removal at retained final guards", async () => {
    const f = await fixture(new Uint8Array([1]));
    const value = await f.source.read(f.grant.binding, f.output, { requestId: "removed-file" });
    await unlink(f.file);
    expect(() => value.assertCurrent()).toThrowError(
      expect.objectContaining({ code: "MANAGER_PEER_UNAVAILABLE" }),
    );
  });
  it("rejects invalid offsets/budgets and missing final native descriptor ports", async () => {
    const f = await fixture(new Uint8Array([1]));
    for (const [offset, maxBytes] of [
      [-1, 1],
      [2, 1],
      [0, MANAGER_PEER_OUTPUT_CHUNK_BYTES + 1],
      [0, 0],
    ])
      await expect(
        f.target.readChunk(
          f.grant,
          {
            operation: "outputBytes",
            deliverableId: "report",
            offset: offset!,
            maxBytes: maxBytes!,
          },
          f.targetAuthority,
          f.peerAuthority,
        ),
      ).rejects.toBeInstanceOf(ManagerPeerError);
    const missing = { ...f.ports };
    delete (missing as Partial<typeof missing>).assertDeliverableCurrent;
    const target = createManagerPeerContent(missing);
    await expect(
      target.readChunk(
        f.grant,
        { operation: "outputBytes", deliverableId: "report", offset: 0, maxBytes: 1 },
        f.targetAuthority,
        f.peerAuthority,
      ),
    ).rejects.toThrow("MANAGER_PEER_UNAVAILABLE");
    target.close();
    await target.settled();
  });
});
