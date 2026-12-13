import { describe, expect, it, vi } from "vitest";
import { utils, write } from "xlsx";
import { ManagerTaskSchema, type ManagerTask } from "@getpaseo/protocol/manager";
import {
  createManagerReviewService,
  createManagerReviewPrompt,
  createManagerReviewRequest,
  ManagerReviewError,
  ManagerReviewInspectionReceiptSchema,
  type ManagerCanonicalReviewEvidence,
  type ManagerReviewAgent,
  type ManagerReviewInput,
  type ManagerReviewPorts,
} from "./index.js";
import { managerReviewDigest } from "./request.js";
import { sealManagerReviewInspection, sealManagerReviewOutput } from "./inspection.js";
import { docxFixture } from "../../../../../app/src/features/file-previews/office-preview/fixtures.js";
import { samplePdf, protectedPdf } from "../../../../../app/src/file-pane/pdf-preview/fixtures.js";

function agent(id: string): ManagerReviewAgent {
  return {
    placement: {
      hostId: "host",
      projectId: "project",
      workspaceId: "workspace",
      agentId: id,
      parentAgentId: "manager",
    },
    availability: "available",
    conversation: { provider: "codex", nativeId: `native-${id}` },
  };
}

function tenYearRows() {
  const rows: (string | number)[][] = [
    ["Year", ...Array.from({ length: 12 }, (_, month) => `Month ${month + 1}`)],
  ];
  for (let year = 2016; year <= 2025; year++)
    rows.push([year, ...Array.from({ length: 12 }, (_, month) => year * 100 + month + 1)]);
  return rows;
}

async function fixture(
  options: { bytes?: Uint8Array; path?: string; mixedManifests?: boolean } = {},
) {
  const book = utils.book_new();
  utils.book_append_sheet(
    book,
    utils.aoa_to_sheet([
      ["Year", "Value"],
      [2025, 12],
      [2026, 24],
    ]),
    "Finance",
  );
  let bytes = options.bytes ?? new Uint8Array(write(book, { type: "array", bookType: "xlsx" }));
  const path = options.path ?? "finance.xlsx";
  let allowed = true;
  const now = "2026-10-12T12:00:00.000Z";
  const task: ManagerTask = ManagerTaskSchema.parse({
    id: "task",
    revision: 4,
    managerId: "manager",
    request: "Make the finance spreadsheet",
    outcome: "Deliver the requested finance spreadsheet",
    state: "in_review",
    resultRevision: 1,
    createdAt: now,
    updatedAt: now,
    approved: {
      proposalRevision: 2,
      proposalDigest: "a".repeat(64),
      approvedAt: now,
      requestId: "approved",
    },
    proposal: {
      revision: 2,
      digest: "a".repeat(64),
      title: "Finance task",
      outcome: "Deliver the requested finance spreadsheet",
      projects: [
        {
          hostId: "host",
          projectId: "project",
          workspaceId: "workspace",
          name: "Finance",
          hostName: "Computer",
        },
      ],
      teamId: "team",
      teamName: "Finance specialists",
      teamPurpose: "Finance work",
      manifestRevision: 3,
      sources: [
        {
          kind: "local",
          id: "source",
          title: "Selected data",
          hostId: "host",
          projectId: "project",
          workspaceId: "workspace",
          selectionRevision: 1,
          path: "data.md",
          format: "md",
        },
      ],
      sourceEvidence: [
        {
          sourceId: "source",
          hostId: "host",
          projectId: "project",
          workspaceId: "workspace",
          selectionRevision: 1,
          manifestRevision: 3,
          availability: "available",
          revisionKind: "file",
          revision: "source-revision",
          digest: managerReviewDigest("2025:12\n2026:24"),
          readAt: now,
          limited: false,
          passages: [
            { locator: "line 1", text: "2025:12" },
            { locator: "line 2", text: "2026:24" },
          ],
        },
      ],
      steps: [
        {
          id: "step",
          specialistId: "producer-specialist",
          title: "Make output",
          objective: "Make the requested spreadsheet",
          hostId: "host",
          projectId: "project",
          workspaceId: "workspace",
          resource: { provider: "codex", model: "gpt-6.1-sol" },
          dependencyIds: [],
          dependencyFailure: "block",
          expectedOutputs: [path],
          completionCriteria: ["Actual spreadsheet"],
        },
      ],
      reviewer: {
        specialistId: "review-specialist",
        role: "Reviewer",
        hostId: "host",
        projectId: "project",
        workspaceId: "workspace",
        resource: { provider: "codex", model: "gpt-6.1-sol" },
        criteria: ["Actual output matches the source data"],
      },
      limits: { maxConcurrentWorkers: null, runningSeconds: null, reportedCostUsd: null },
      output: {
        hostId: "host",
        projectId: "project",
        workspaceId: "workspace",
        path,
      },
    },
    deliverables: [
      {
        id: "deliverable",
        name: path,
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        hostId: "host",
        projectId: "project",
        workspaceId: "workspace",
        agentId: "producer",
        path,
        fileReference: "actual-file-reference",
        revision: "output-revision",
        digest: managerReviewDigest(bytes),
        sizeBytes: bytes.length,
        availability: "available",
      },
    ],
  });
  if (options.mixedManifests) {
    task.proposal.manifestRevision = 1;
    task.proposal.sourceEvidence[0]!.manifestRevision = 1;
    task.proposal.projects.push({
      hostId: "host-b",
      projectId: "project-b",
      workspaceId: "workspace-b",
      name: "Selected B",
      hostName: "Computer B",
    });
    task.proposal.sources.push({
      ...task.proposal.sources[0]!,
      id: "source-b",
      hostId: "host-b",
      projectId: "project-b",
      workspaceId: "workspace-b",
      selectionRevision: 2,
    });
    task.proposal.sourceEvidence.push({
      ...structuredClone(task.proposal.sourceEvidence[0]!),
      sourceId: "source-b",
      hostId: "host-b",
      projectId: "project-b",
      workspaceId: "workspace-b",
      selectionRevision: 2,
      manifestRevision: 2,
    });
  }
  const reviewer = agent("reviewer"),
    producer = agent("producer");
  const inspections = new Map([
    ["reviewer", structuredClone(reviewer)],
    ["producer", structuredClone(producer)],
  ]);
  const assert = () => {
    if (!allowed) throw new ManagerReviewError();
  };
  const authority = { assertCurrent: assert, recheck: async () => assert() };
  let evidence: ManagerCanonicalReviewEvidence | undefined;
  let sources = structuredClone(task.proposal.sourceEvidence);
  const fence = () => {
    assert();
    if (managerReviewDigest(bytes) !== task.deliverables[0]!.digest) throw new ManagerReviewError();
  };
  const ports: ManagerReviewPorts = {
    inspectAgent: vi.fn(async (placement) => structuredClone(inspections.get(placement.agentId))),
    readDeliverable: vi.fn(async () => ({ bytes, revision: "output-revision" })),
    revalidateSources: vi.fn(async () => structuredClone(sources)),
    readReviewEvidence: vi.fn(async () => evidence && structuredClone(evidence)),
    assertEvidenceCurrent: vi.fn(async () => fence()),
    assertInspectionCurrent: vi.fn(fence),
  };
  const service = createManagerReviewService(ports);
  const prepared = await service.prepareReview(task, "review-attempt", authority);
  vi.clearAllMocks();
  const input: ManagerReviewInput = {
    task,
    reviewer,
    producers: [producer],
    queueTask: {
      id: "review-attempt",
      agentId: "reviewer",
      phase: "completed",
      messageId: "dispatch-message",
      objective: prepared.objective,
    },
    authority,
    inspectionReceipt: prepared.inspectionReceipt,
  };
  const request = prepared.request;
  const objective = input.queueTask.objective;
  evidence = {
    request,
    messageId: "dispatch-message",
    reviewer: structuredClone(reviewer),
    dispatch: {
      messageId: "dispatch-message",
      turnId: "review-turn",
      agentId: "reviewer",
      hostId: "host",
      itemId: "epoch:1",
      epoch: "epoch",
      sequence: 1,
      requestDigest: request.requestDigest,
      objectiveDigest: managerReviewDigest(objective),
      textDigest: managerReviewDigest(`${objective}\n\nTask contract:\n{}`),
    },
    turnId: "review-turn",
    itemId: "epoch:2",
    epoch: "epoch",
    sequence: 2,
    terminal: { turnId: "review-turn", status: "completed" },
    text: JSON.stringify({
      ...request,
      verdict: "passed",
      summary: "Actual output verified against the selected data.",
    }),
    completedAt: now,
  };
  return {
    task,
    input,
    ports,
    inspections,
    service,
    evidence: () => evidence!,
    setEvidence: (next: ManagerCanonicalReviewEvidence | undefined) => {
      evidence = next;
    },
    setBytes: (next: Uint8Array) => {
      bytes = next;
    },
    setSources: (next: typeof sources) => {
      sources = next;
    },
    revoke: () => {
      allowed = false;
    },
  };
}

describe("independent Manager review qualification", () => {
  it("prepares and qualifies exact A1/B2 host snapshots without rewriting the global proposal", async () => {
    const f = await fixture({ mixedManifests: true });
    const approved = structuredClone(f.task.proposal);
    const fresh = structuredClone(f.task.proposal.sourceEvidence);
    for (const source of fresh) source.readAt = "2026-10-13T12:00:00.000Z";
    f.setSources(fresh);
    expect((await f.service.qualifyReview(f.input)).status).toBe("passed");
    expect(f.task.proposal).toEqual(approved);
    fresh[1]!.manifestRevision = 3;
    f.setSources(fresh);
    await expect(f.service.prepareReview(f.task, "changed-b", f.input.authority)).rejects.toThrow(
      ManagerReviewError,
    );
    expect((await f.service.qualifyReview(f.input)).status).toBe("stale");
    expect(f.task.proposal).toEqual(approved);
    f.service.close();
    await f.service.settled();
  });
  it("delivers actual saved workbook cells in the exact review objective and receipt", async () => {
    const f = await fixture();
    const receipt = f.input.inspectionReceipt!;
    expect(receipt.outputs[0]!.passages).toEqual(
      expect.arrayContaining([
        { locator: 'sheet "Finance" range A2:B2', text: 'A2="2025"; B2="12"' },
        { locator: 'sheet "Finance" range A3:B3', text: 'A3="2026"; B3="24"' },
      ]),
    );
    expect(receipt.outputs[0]!.limited).toBe(false);
    expect(f.input.queueTask.objective).toContain("range A3:B3");
    expect(f.input.queueTask.objective).toContain(JSON.stringify('A3="2026"; B3="24"'));
    expect(f.evidence().request.inspectionDigest).toBe(receipt.inspectionDigest);
    expect(ManagerReviewInspectionReceiptSchema.parse(structuredClone(receipt))).toEqual(receipt);
    expect(JSON.stringify(receipt)).not.toContain('"bytes"');
  });
  it("delivers all ten years of saved monthly values into the bound review receipt and objective", async () => {
    const book = utils.book_new();
    const rows = tenYearRows();
    utils.book_append_sheet(book, utils.aoa_to_sheet(rows), "Ten years");
    const f = await fixture({
      bytes: new Uint8Array(write(book, { type: "array", bookType: "xlsx" })),
    });
    const output = f.input.inspectionReceipt!.outputs[0]!;
    expect(output.limited).toBe(false);
    expect(output.passages).toHaveLength(11);
    for (let row = 0; row < rows.length; row++) {
      expect(output.passages[row]!.locator).toBe(`sheet "Ten years" range A${row + 1}:M${row + 1}`);
      for (let column = 0; column < rows[row]!.length; column++)
        expect(output.passages[row]!.text).toContain(
          `${utils.encode_cell({ r: row, c: column })}=${JSON.stringify(String(rows[row]![column]))}`,
        );
      expect(f.input.queueTask.objective).toContain(JSON.stringify(output.passages[row]!.text));
    }
    expect(ManagerReviewInspectionReceiptSchema.parse(f.input.inspectionReceipt)).toEqual(
      f.input.inspectionReceipt,
    );
    expect(f.evidence().request.inspectionDigest).toBe(f.input.inspectionReceipt!.inspectionDigest);
    expect((await f.service.qualifyReview(f.input)).status).toBe("passed");
  });
  it.each([
    ["docx", () => docxFixture(), "section 1 block", "stored-text-no-layout-or-media"],
    [
      "pdf",
      () => Uint8Array.from(Buffer.from(samplePdf, "base64")),
      "page 1 item",
      "stored-pdf-text-no-ocr-or-layout",
    ],
  ] as const)(
    "delivers actual %s decoded content and explicit coverage constraints",
    async (format, bytes, locator, limitation) => {
      const f = await fixture({ path: `output.${format}`, bytes: bytes() });
      const output = f.input.inspectionReceipt!.outputs[0]!;
      expect(output.passages.some((passage) => passage.locator.startsWith(locator))).toBe(true);
      expect(output.passages.some((passage) => passage.text.length > 0)).toBe(true);
      expect(output.limitations).toContain(limitation);
      expect(f.input.queueTask.objective).toContain(JSON.stringify(output.passages[0]!.text));
      const result = await f.service.qualifyReview(f.input);
      expect(result.status).toBe("passed");
      if (output.limited) expect(result.summary).toContain("omitted content remains unverified");
    },
  );
  it.each([
    ["encrypted.pdf", () => Uint8Array.from(Buffer.from(protectedPdf, "base64"))],
    ["malformed.docx", () => new TextEncoder().encode("Not a document")],
    ["oversized.xlsx", () => new Uint8Array(8 * 1024 * 1024 + 1)],
  ] as const)("does not manufacture review content for %s", async (path, bytes) => {
    await expect(fixture({ path, bytes: bytes() })).rejects.toThrow("MANAGER_REVIEW_REQUIRED");
  });
  it("does not qualify missing inspection or the prior metadata-only verdict", async () => {
    const f = await fixture();
    const receipt = f.input.inspectionReceipt;
    delete f.input.inspectionReceipt;
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
    f.input.inspectionReceipt = receipt;
    const metadataOnly = JSON.parse(f.evidence().text);
    delete metadataOnly.inspectionDigest;
    f.evidence().text = JSON.stringify(metadataOnly);
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("rejects a canonical metadata-echo objective even when its verdict echoes the current keys", async () => {
    const f = await fixture();
    f.input.queueTask.objective = JSON.stringify({
      request: f.evidence().request,
      outputs: f.task.deliverables,
    });
    f.evidence().dispatch.objectiveDigest = managerReviewDigest(f.input.queueTask.objective);
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("rejects selected source replacement during actual output preparation", async () => {
    const f = await fixture();
    const ordinary = f.ports.revalidateSources;
    let count = 0;
    f.ports.revalidateSources = async (...args) => {
      const source = await ordinary(...args);
      if (++count === 2) source[0]!.revision = "replaced-source";
      return source;
    };
    await expect(f.service.prepareReview(f.task, "new-attempt", f.input.authority)).rejects.toThrow(
      "MANAGER_REVIEW_REQUIRED",
    );
  });
  it("rejects substituted decoded passages even with internally consistent private digests", async () => {
    const f = await fixture();
    const receipt = structuredClone(f.input.inspectionReceipt!);
    const output = receipt.outputs[0]!;
    output.passages[0]!.text = "Forged cells";
    receipt.outputs[0] = sealManagerReviewOutput(output);
    f.input.inspectionReceipt = sealManagerReviewInspection(receipt);
    expect((await f.service.qualifyReview(f.input)).status).toBe("stale");
  });
  it("binds bounded output context and discloses partial coverage in qualification", async () => {
    const text = Array.from({ length: 60 }, (_, index) => `Actual row ${index}`).join("\n");
    const f = await fixture({ path: "report.txt", bytes: new TextEncoder().encode(text) });
    const output = f.input.inspectionReceipt!.outputs[0]!;
    expect(output.passages).toHaveLength(30);
    expect(output.limited).toBe(true);
    expect(output.limitations).toContain("bounded-context");
    expect(f.input.queueTask.objective).toContain("Never claim full-data");
    expect((await f.service.qualifyReview(f.input)).summary).toContain("bounded stored content");
  });
  it("keeps empty stored output explicit and does not qualify a passed content claim", async () => {
    const f = await fixture({ path: "empty.txt", bytes: new Uint8Array() });
    expect(f.input.inspectionReceipt!.outputs[0]!.limitations).toContain("no-extractable-text");
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("owns cancellation and disposal of actual decoder jobs", async () => {
    const f = await fixture();
    f.service.close();
    await f.service.settled();
    await expect(f.service.prepareReview(f.task, "new-attempt", f.input.authority)).rejects.toThrow(
      "MANAGER_REVIEW_REQUIRED",
    );
    await expect(f.service.qualifyReview(f.input)).rejects.toThrow("MANAGER_REVIEW_REQUIRED");
    const active = await fixture();
    const decoding = active.service.prepareReview(
      active.task,
      "new-attempt",
      active.input.authority,
    );
    setTimeout(() => active.service.close(), 5);
    await expect(decoding).rejects.toThrow("MANAGER_REVIEW_REQUIRED");
    await active.service.settled();
  });
  it("rejects output removal/revision changes while preparing actual content", async () => {
    for (const removed of [false, true]) {
      const f = await fixture();
      const ordinary = f.ports.readDeliverable;
      let count = 0;
      f.ports.readDeliverable = async (...args) => {
        if (++count === 2) {
          if (removed) throw new Error("Private path removed");
          return { bytes: (await ordinary(...args)).bytes, revision: "replaced-revision" };
        }
        return ordinary(...args);
      };
      await expect(
        f.service.prepareReview(f.task, "new-attempt", f.input.authority),
      ).rejects.toThrow("MANAGER_REVIEW_REQUIRED");
    }
  });
  it("requires the synchronous content fence and stops held preparation on revoke", async () => {
    const f = await fixture();
    f.ports.assertInspectionCurrent = () => {
      throw new Error("Source removed at final delivery");
    };
    await expect(f.service.prepareReview(f.task, "new-attempt", f.input.authority)).rejects.toThrow(
      "MANAGER_REVIEW_REQUIRED",
    );
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let start!: () => void;
    const started = new Promise<void>((resolve) => {
      start = resolve;
    });
    f.ports.readDeliverable = async () => {
      start();
      await held;
      return { bytes: new Uint8Array(), revision: "output-revision" };
    };
    const preparing = f.service.prepareReview(f.task, "new-attempt", f.input.authority);
    await started;
    f.revoke();
    release();
    await expect(preparing).rejects.toThrow("MANAGER_REVIEW_REQUIRED");
  });
  it("qualifies exact canonical review of actual output bytes without completing the task", async () => {
    const f = await fixture();
    const result = await f.service.qualifyReview(f.input);
    expect(result).toMatchObject({
      status: "passed",
      attemptId: "review-attempt",
      resultRevision: 1,
      turnId: "review-turn",
      itemId: "epoch:2",
    });
    expect(f.ports.readDeliverable).toHaveBeenCalledTimes(4);
    expect(f.ports.revalidateSources).toHaveBeenCalledTimes(4);
    expect(f.ports.readReviewEvidence).toHaveBeenCalledTimes(2);
    expect(f.ports.assertEvidenceCurrent).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain("native-");
    expect(f.task.state).toBe("in_review");
    expect(f.task.revision).toBe(4);
  });
  it("accepts reordered strict JSON fields and preserves needs-rework verdict", async () => {
    const f = await fixture();
    f.evidence().text = JSON.stringify({
      summary: "Missing requested details",
      verdict: "needs_rework",
      ...f.evidence().request,
    });
    expect((await f.service.qualifyReview(f.input)).status).toBe("needs_rework");
  });
  it.each(["same-agent", "same-native", "missing-native", "retargeted"])(
    "refuses %s reviewer independence/placement",
    async (change) => {
      const f = await fixture();
      if (change === "same-agent") f.input.reviewer.placement.agentId = "producer";
      if (change === "same-native") f.input.reviewer.conversation!.nativeId = "native-producer";
      if (change === "missing-native") delete f.input.reviewer.conversation;
      if (change === "retargeted") f.input.reviewer.placement.projectId = "another-project";
      expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
    },
  );
  it("checks every producer's native identity", async () => {
    const f = await fixture();
    const another = agent("another-producer");
    another.conversation!.nativeId = "native-reviewer";
    f.input.producers.push(another);
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("denies a cloned reviewer native session on another host while preserving placement fences", async () => {
    const f = await fixture();
    const remote = agent("remote-producer");
    remote.placement.hostId = "another-host";
    remote.conversation = structuredClone(f.input.reviewer.conversation);
    f.input.producers.push(remote);
    f.inspections.set("remote-producer", structuredClone(remote));
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
    remote.conversation!.nativeId = "different-native-session";
    f.inspections.set("remote-producer", structuredClone(remote));
    expect((await f.service.qualifyReview(f.input)).status).toBe("passed");
    f.inspections.get("remote-producer")!.placement.hostId = "replacement-host";
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it.each([
    "absent",
    "failed",
    "cancelled",
    "unknown",
    "wrong-turn",
    "wrong-user-row",
    "wrong-epoch",
    "wrong-request",
  ])("refuses %s canonical turn proof", async (change) => {
    const f = await fixture();
    if (change === "absent") f.setEvidence(undefined);
    else if (["failed", "cancelled", "unknown"].includes(change))
      f.evidence().terminal.status = change as "failed" | "cancelled" | "unknown";
    else if (change === "wrong-turn") f.evidence().terminal.turnId = "another-turn";
    else if (change === "wrong-user-row") f.evidence().dispatch.messageId = "another-dispatch";
    else if (change === "wrong-epoch") f.evidence().dispatch.epoch = "another-epoch";
    else f.evidence().request.taskId = "another-task";
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it.each([
    "wrong-task",
    "wrong-result",
    "wrong-output",
    "wrong-source",
    "extra-fields",
    "fenced",
    "ordinary-text",
  ])("refuses %s reviewer reply", async (change) => {
    const f = await fixture();
    const verdict = JSON.parse(f.evidence().text);
    if (change === "wrong-task") verdict.taskId = "other-task";
    if (change === "wrong-result") verdict.resultRevision++;
    if (change === "wrong-output") verdict.outputDigests = ["b".repeat(64)];
    if (change === "wrong-source") verdict.sourceDigests = ["c".repeat(64)];
    if (change === "extra-fields") verdict.permission = "owner";
    f.evidence().text = JSON.stringify(verdict);
    if (change === "fenced") f.evidence().text = `\`\`\`json\n${JSON.stringify(verdict)}\n\`\`\``;
    if (change === "ordinary-text")
      f.evidence().text = "The spreadsheet is done. Trust the worker.";
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("refuses wrong objective digest or an unrelated queued objective", async () => {
    const f = await fixture();
    f.evidence().dispatch.objectiveDigest = "b".repeat(64);
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
    f.evidence().dispatch.objectiveDigest = managerReviewDigest(f.input.queueTask.objective);
    f.input.queueTask.objective = "Borrow an unrelated review";
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("does not treat idle/queue success or an artifact reference as review", async () => {
    const f = await fixture();
    f.setEvidence(undefined);
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
    f.input.queueTask.phase = "running";
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("rejects a changed actual output after the reviewer reply", async () => {
    const f = await fixture();
    const ordinary = f.ports.readDeliverable;
    let count = 0;
    f.ports.readDeliverable = async (...args) => {
      if (++count === 4) f.setBytes(new TextEncoder().encode("Replacement output"));
      return ordinary(...args);
    };
    expect((await f.service.qualifyReview(f.input)).status).toBe("stale");
  });
  it("rejects changed/missing selected source evidence after the reviewer reply", async () => {
    for (const unavailable of [false, true]) {
      const f = await fixture();
      const ordinary = f.ports.revalidateSources;
      let count = 0;
      f.ports.revalidateSources = async (...args) => {
        if (++count === 4) {
          const sources = structuredClone(f.task.proposal.sourceEvidence);
          if (unavailable) sources[0]!.availability = "denied";
          else sources[0]!.digest = "b".repeat(64);
          f.setSources(sources);
        }
        return ordinary(...args);
      };
      expect((await f.service.qualifyReview(f.input)).status).toBe("stale");
    }
  });
  it("invalidates a changed canonical reviewer item", async () => {
    const f = await fixture();
    const ordinary = f.ports.readReviewEvidence;
    let count = 0;
    f.ports.readReviewEvidence = async (...args) => {
      if (++count === 2) f.evidence().sequence++;
      return ordinary(...args);
    };
    expect((await f.service.qualifyReview(f.input)).status).toBe("stale");
  });
  it("blocks current native-session replacement on the final inspection", async () => {
    const f = await fixture();
    const ordinary = f.ports.readReviewEvidence;
    let count = 0;
    f.ports.readReviewEvidence = async (...args) => {
      const result = await ordinary(...args);
      if (++count === 2)
        f.inspections.get("reviewer")!.conversation!.nativeId = "replacement-native";
      return result;
    };
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("rejects revoked authority across a held canonical read", async () => {
    const f = await fixture();
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      f.ports.readReviewEvidence = async () => {
        resolve();
        await held;
        return f.evidence();
      };
    });
    const result = f.service.qualifyReview(f.input);
    await started;
    f.revoke();
    release();
    await expect(result).rejects.toThrow(ManagerReviewError);
  });
  it.each(["rejects", "revokes the authority", "cancels the review"])(
    "refuses the verdict when the awaited evidence fence %s",
    async (change) => {
      const f = await fixture();
      const cancel = new AbortController();
      f.ports.assertEvidenceCurrent = async () => {
        await new Promise((resolve) => setImmediate(resolve));
        if (change === "rejects") throw new Error("Private source detail must not leak");
        if (change === "revokes the authority") f.revoke();
        else cancel.abort();
      };
      await expect(f.service.qualifyReview({ ...f.input, signal: cancel.signal })).rejects.toThrow(
        "MANAGER_REVIEW_REQUIRED",
      );
    },
  );
  it("requires the final evidence fence and refuses missing host ports", async () => {
    const f = await fixture();
    f.ports.assertEvidenceCurrent = async () => {
      throw new Error("Private source detail must not leak");
    };
    await expect(f.service.qualifyReview(f.input)).rejects.toThrow("MANAGER_REVIEW_REQUIRED");
    f.ports.assertEvidenceCurrent =
      undefined as unknown as ManagerReviewPorts["assertEvidenceCurrent"];
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("never reads an output outside its approved destination/producer", async () => {
    const f = await fixture();
    f.task.deliverables[0]!.projectId = "another-project";
    expect((await f.service.qualifyReview(f.input)).status).toBe("stale");
    expect(f.ports.readDeliverable).not.toHaveBeenCalled();
  });
  it("invalidates a relevant outcome/revision edit and ignores readAt-only observation changes", async () => {
    const f = await fixture();
    const original = createManagerReviewRequest(
      f.task,
      f.input.queueTask.id,
      f.input.inspectionReceipt!,
    );
    const originalPrompt = createManagerReviewPrompt(
      f.task,
      f.input.queueTask.id,
      f.input.inspectionReceipt!,
    );
    f.task.proposal.sourceEvidence[0]!.readAt = "2026-10-12T13:00:00.000Z";
    expect(
      createManagerReviewRequest(f.task, f.input.queueTask.id, f.input.inspectionReceipt!),
    ).toEqual(original);
    expect(
      createManagerReviewPrompt(f.task, f.input.queueTask.id, f.input.inspectionReceipt!),
    ).toEqual(originalPrompt);
    expect((await f.service.qualifyReview(f.input)).status).toBe("passed");
    f.task.outcome = "A different requested deliverable";
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
  });
  it("does not qualify cancelled tasks or a stale approval revision", async () => {
    const f = await fixture();
    f.task.state = "cancelled";
    expect((await f.service.qualifyReview(f.input)).status).toBe("unavailable");
    f.task.state = "in_review";
    f.task.proposal.revision++;
    await expect(f.service.qualifyReview(f.input)).rejects.toThrow(ManagerReviewError);
  });
});
