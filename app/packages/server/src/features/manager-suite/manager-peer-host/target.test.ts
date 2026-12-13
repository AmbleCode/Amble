import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createManagerPeerTarget } from "./target.js";

// The packet builders have their own suites. These tests cover the evidence fence around them.
vi.mock("../manager-host/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  captureManagerAuthority: () => ({
    requestId: "peer:target",
    principalKey: "principal",
    durablePrincipal: { principalId: "owner" },
    assertScope() {},
    assertCurrent() {},
  }),
}));
vi.mock("../manager-review/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ManagerReviewVerdictSchema: { parse: (value: unknown) => value },
  createManagerReviewRequest: () => ({ outputDigests: [] }),
  createManagerExecutionReviewRequest: () => ({ outputDigests: [] }),
}));
vi.mock("../manager-peer-evidence/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ManagerPeerEvidencePacketSchema: { parse: (value: unknown) => value },
}));
vi.mock("../manager-peer-execution/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ManagerPeerExecutionEvidenceSchema: { parse: (value: unknown) => value },
  createManagerPeerExecutionReviewContext: () => ({}),
}));

const digest = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

type ReadKind = "status" | "review" | "execution review";

function fixture(kind: ReadKind) {
  const state = {
    revision: 1,
    revoked: false,
    replaced: false,
    duringHeadRead: async () => {},
  };
  const content = Buffer.from("reviewed output");
  const output = {
    hostId: "target",
    availability: "available",
    revision: "r1",
    digest: digest(content),
    sizeBytes: content.length,
  };
  const binding = {
    grantId: "grant",
    targetTaskId: "task",
    targetHostId: "target",
    targetProjectId: "project",
    targetWorkspaceId: "workspace",
  };
  const proposal = {
    digest: "proposal",
    revision: 1,
    steps: [],
    reviewer: { hostId: "other" },
    sources: [],
    sourceEvidence: [],
  };
  const grant = {
    binding,
    enrollment: { task: { proposal } },
    receipt: { targetPrincipal: { principalId: "local-owner", generation: "g" } },
  };
  const task = () => ({
    id: "task",
    revision: state.revision,
    resultRevision: 1,
    state: "in_review",
    proposal,
    deliverables: [output],
  });
  const lane = () => {
    if (state.revoked) throw new Error("LANE_REVOKED");
  };
  const verdictText = JSON.stringify({ outputDigests: [] });
  const conversation = { provider: "codex", nativeId: "native-reviewer" };
  const witness = {
    conversation,
    agentId: "reviewer",
    turnId: "turn",
    messageId: "message",
    completedAt: 1,
    user: { sequence: 1, epoch: "epoch", textDigest: digest("prompt") },
    assistant: { sequence: 2, itemId: "item", text: verdictText },
  };
  const inspection = {
    attemptId: "attempt",
    outputs: [],
    sourceLimited: false,
    sourceDigests: [],
    inspectionDigest: "inspection",
  };
  const execution = { generation: 0, planDigest: "plan" };
  const packet = {
    binding,
    association: {
      coreTaskId: "task",
      coreProposalDigest: "proposal",
      coreProposalRevision: 1,
      associationRevision: 1,
      operationReservationId: "reservation",
    },
    sourceTask: { proposal, resultRevision: 1, deliverables: [output] },
    execution,
    inspection,
    packetDigest: "packet",
    producerTerminals: [],
    producerPlacements: [],
    producerWitnesses: [],
  };
  const review = {
    witness,
    packet,
    queued: { phase: "completed" },
    record: { steps: [{ inspection: { placement: { hostId: "target" } } }] },
  };
  const host = {
    files: {
      async capturePlacement() {},
      assertPlacement() {},
      readFile: async () => ({ revision: "r1", bytes: content }),
      assertFile() {
        if (state.replaced) throw new Error("OUTPUT_REPLACED");
      },
    },
    assertNativeSourceCurrent() {},
    store: {
      getTask: () => ({
        task: task(),
        approvedEnvelope: proposal,
        durablePrincipal: { principalId: "owner" },
        delegation: { binding, revision: 1, operationReservationId: "reservation" },
      }),
      execution: {
        list: () =>
          kind === "execution review"
            ? [{ requestId: "attempt", executionReviewDispatch: {} }]
            : [],
      },
    },
    service: {
      readDelegatedTask: async () => ({ task: task(), snapshot: { deliverables: [output] } }),
      readDelegatedReview: async () => review,
      readDelegatedExecutionReview: async () => review,
      getEffectiveExecution: () => ({ execution, assertCurrent() {} }),
    },
  };
  const target = createManagerPeerTarget({
    hostId: "target",
    authority: {} as never,
    host: () => host as never,
    peer: () =>
      ({
        service: {
          assertContinuationCurrent: lane,
          assertFinishedReadCurrent: lane,
          getCurrentExecutionObservation: () => ({ execution, assertCurrent: lane }),
        },
      }) as never,
    agents: {
      readCommittedTimeline: async () => ({
        epoch: "epoch",
        sequence: 2,
        rows: [
          {
            seq: 1,
            turnId: "turn",
            item: { type: "user_message", clientMessageId: "message", text: "prompt" },
          },
          { seq: 2, turnId: "turn", item: { type: "assistant_message", text: verdictText } },
        ],
      }),
      awaitTimelineSettled: async () => {},
      getTimelineHead: async () => {
        await state.duringHeadRead();
        return { epoch: "epoch", seq: 2 };
      },
      getAgent: () => ({
        persistence: { provider: conversation.provider, sessionId: conversation.nativeId },
      }),
    } as never,
    queue: {} as never,
    resource: async () => {},
  });
  const peer = {
    grant,
    requestId: "request",
    reservationId: "reservation",
    assertCurrent: lane,
  } as never;
  const payload = (
    kind === "status"
      ? { operation: "status" }
      : { operation: "reviewEvidence", attemptId: "attempt" }
  ) as never;
  return {
    state,
    /** Reads the evidence and returns the final fence the peer service runs before releasing it. */
    async read() {
      const evidence = await target.targetPorts.readEvidence!(grant as never, payload, peer);
      return () =>
        target.targetPorts.assertEvidenceCurrent!(grant as never, payload, evidence, peer);
    },
  };
}

describe("the target's final evidence fence", () => {
  it.each<ReadKind>(["status", "review", "execution review"])(
    "releases unchanged %s evidence",
    async (kind) => {
      const release = await fixture(kind).read();
      await expect(release()).resolves.toBeUndefined();
    },
  );

  it.each<ReadKind>(["status", "review", "execution review"])(
    "refuses %s evidence when the output is replaced after the read",
    async (kind) => {
      const f = fixture(kind);
      const release = await f.read();
      f.state.replaced = true;
      await expect(release()).rejects.toThrow("OUTPUT_REPLACED");
    },
  );

  it.each<ReadKind>(["review", "execution review"])(
    "refuses %s evidence when the timeline read fails",
    async (kind) => {
      const f = fixture(kind);
      const release = await f.read();
      f.state.duringHeadRead = async () => {
        throw new Error("TIMELINE_UNREADABLE");
      };
      await expect(release()).rejects.toThrow("TIMELINE_UNREADABLE");
    },
  );

  it.each<ReadKind>(["review", "execution review"])(
    "refuses %s evidence when the task is revised during the timeline read",
    async (kind) => {
      const f = fixture(kind);
      const release = await f.read();
      f.state.duringHeadRead = async () => {
        f.state.revision = 2;
      };
      await expect(release()).rejects.toMatchObject({ code: "MANAGER_PEER_REVOKED" });
    },
  );

  it.each<ReadKind>(["review", "execution review"])(
    "refuses %s evidence when the lane is revoked during the timeline read",
    async (kind) => {
      const f = fixture(kind);
      const release = await f.read();
      f.state.duringHeadRead = async () => {
        f.state.revoked = true;
      };
      await expect(release()).rejects.toThrow("LANE_REVOKED");
    },
  );
});
