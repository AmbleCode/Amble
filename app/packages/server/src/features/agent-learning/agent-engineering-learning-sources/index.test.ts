import { expect, test, vi } from "vitest";
import type {
  AgentManager,
  ManagedAgent,
  AgentTimelineRow,
} from "../../../server/agent/agent-manager.js";
import {
  createAgentEngineeringLearningSources,
  learningMessageRevision,
  type AgentEngineeringLearningSourcesPorts,
} from "./index.js";
import type { RunEvidenceRecord } from "../../verification/run-evidence/index.js";
const row: AgentTimelineRow = {
  seq: 1,
  timestamp: "2026-10-24T00:00:00.000Z",
  turnId: "turn",
  item: { type: "user_message", messageId: "message", text: "Remember this correction." },
};
function fixture() {
  let allowed = true;
  let record = {
    id: "agent",
    provider: "codex",
    cwd: "/registered",
    workspaceId: "workspace",
    config: { provider: "codex", model: "model" },
    persistence: null,
    session: {},
  } as unknown as ManagedAgent;
  const readCommittedTimeline = vi.fn(async () => ({ epoch: "epoch", sequence: 1, rows: [row] }));
  const agents = {
    getAgent: () => ({ ...record }),
    readCommittedTimeline,
    getSongRunIdentity: () => null,
  } satisfies Pick<AgentManager, "getAgent" | "readCommittedTimeline" | "getSongRunIdentity">;
  const ports: AgentEngineeringLearningSourcesPorts = {
    agents,
    skills: { readCatalogConfiguration: async () => null },
    songAccess: async () => null,
    authorizeAgent: async () => allowed,
    agentIds: async () => ["agent"],
    catalogProject: async () => ({
      projectId: "project",
      projectName: "Project",
      rootPath: "/registered",
    }),
    run: async () => null,
    check: async () => null,
  };
  const access = {
    projectId: "project",
    root: "/registered",
    authorize: async () => allowed,
    current: () => allowed,
  };
  return {
    service: createAgentEngineeringLearningSources(ports),
    ports,
    access,
    readCommittedTimeline,
    deny: () => {
      allowed = false;
    },
    change: () => {
      record = { ...record, provider: "claude" };
    },
  };
}
test("real shallow-copy AgentManager getter retains exact stable selected message evidence", async () => {
  const f = fixture();
  const value = await f.service.readSelectedMessage(f.access, "agent", "message");
  expect(value).toMatchObject({
    id: "message",
    conversationId: "agent",
    provider: "codex",
    role: "user",
    revision: learningMessageRevision("epoch", row),
  });
  expect(await f.service.readSelectedMessage(f.access, "agent", "missing")).toBeNull();
});
test("provider/config/placement transition during committed read prevents source reuse", async () => {
  const f = fixture();
  f.readCommittedTimeline.mockImplementation(async () => {
    f.change();
    return { epoch: "epoch", sequence: 1, rows: [row] };
  });
  expect(await f.service.readSelectedMessage(f.access, "agent", "message")).toBeNull();
});
test("denied project is checked before durable timeline reads", async () => {
  const f = fixture();
  f.deny();
  await expect(f.service.readSelectedMessage(f.access, "agent", "message")).rejects.toThrow(
    "AGENT_ENGINEERING_DENIED",
  );
  expect(f.readCommittedTimeline).not.toHaveBeenCalled();
});

test("evaluation profiles come from exact immutable publication bytes, including withdrawal, never a catalog name", async () => {
  const f = fixture();
  const skill = {
    id: "publication",
    dotId: "dot",
    proposalId: "proposal",
    proposalDigest: "e".repeat(64),
    name: "Published skill",
    content: "Reviewed instructions",
    digest: "a".repeat(64),
    publishedAt: 7,
    withdrawn: false,
    files: [
      { path: "amble-evaluation-profile.json", content: '{"version":1}', digest: "b".repeat(64) },
    ],
  };
  f.ports.learning = {
    readPublishedVersion: vi.fn(async () => skill),
    readPublishedVersionProof: async () => {
      const withdrawn = skill.withdrawn;
      return { skill: structuredClone(skill), current: () => skill.withdrawn === withdrawn };
    },
    inspectDeliveryMetadata: async () => {
      throw new Error("unused");
    },
    readRunDeliveryMetadata: async () => [],
  };
  f.ports.songAccess = async () => ({
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
  });
  const ref = { id: skill.id, version: "7", digest: skill.digest };
  expect(await f.service.readEvaluationVersion(f.access, ref)).toEqual({
    skill: ref,
    withdrawn: false,
    files: [
      { path: "SKILL.md", content: skill.content },
      { path: skill.files[0].path, content: skill.files[0].content },
    ],
  });
  expect(
    await f.service.readEvaluationVersion(f.access, { ...ref, version: "wrong-version" }),
  ).toBeNull();
  expect(
    await f.service.readEvaluationVersion(f.access, { ...ref, digest: "f".repeat(64) }),
  ).toBeNull();
  const proof = await f.service.capturePublicationCurrent(f.access, ref, false);
  expect(proof?.()).toBe(true);
  expect(await f.service.capturePublicationCurrent(f.access, ref, true)).toBeNull();
  skill.withdrawn = true;
  expect(proof?.()).toBe(false);
  expect(await f.service.readPublication(f.access, ref)).toEqual({ ...ref, withdrawn: true });
  const withdrawn = await f.service.capturePublicationCurrent(f.access, ref, true);
  expect(withdrawn?.()).toBe(true);
  f.change();
  expect(withdrawn?.()).toBe(false);
});

test("catalog publication metadata without an existing synchronous owner proof remains unqualified", async () => {
  const f = fixture();
  expect(
    await f.service.capturePublicationCurrent(
      f.access,
      { id: "catalog", version: "1", digest: "a".repeat(64) },
      false,
    ),
  ).toBeNull();
});

test("exact canonical run snapshot plus successful same-turn tool access establishes loaded, not instruction consumption", async () => {
  const f = fixture();
  const version = { id: "publication", version: "1", digest: "a".repeat(64), withdrawn: false };
  const metadata = { id: "snapshot", agentId: "agent", digest: "b".repeat(64), skills: [version] };
  f.ports.learning = {
    readPublishedVersion: async () => null,
    inspectDeliveryMetadata: async () => metadata,
    readRunDeliveryMetadata: vi.fn(async (_access, _agent, token) =>
      token === "canonical-token" ? [metadata] : [],
    ),
  };
  const record: RunEvidenceRecord = {
    version: 1,
    scope: {
      computerId: "computer",
      projectId: "project",
      workspaceId: "workspace",
      agentId: "agent",
      runId: "request",
    },
    currentSource: { revision: "s1", policyRevision: "p1" },
    observedAt: "2026-10-24T00:00:00.000Z",
    run: null,
    checks: [],
    reviews: [],
    usage: null,
    coverage: { run: "unknown", checks: "missing", review: "missing", usage: "missing" },
    blockers: [],
  };
  f.ports.run = async () => ({
    record,
    nativeRunToken: "canonical-token",
    taskCategory: null,
    elapsedMs: null,
  });
  f.ports.songAccess = async () => ({
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
  });
  f.ports.agents.getSongRunIdentity = () => ({
    runToken: "canonical-token",
    turnId: "native-turn",
  });
  const tool: AgentTimelineRow = {
    seq: 2,
    timestamp: row.timestamp,
    turnId: "native-turn",
    item: {
      type: "tool_call",
      callId: "call",
      name: "copilotkit_load_skill",
      status: "completed",
      error: null,
      detail: {
        type: "unknown",
        input: { snapshot_id: "snapshot", skill_name: "publication" },
        output: {
          structuredContent: {
            type: "skill",
            snapshotId: "snapshot",
            skill: { id: "publication", digest: version.digest },
          },
        },
      },
    },
  };
  f.readCommittedTimeline.mockResolvedValue({ epoch: "epoch", sequence: 2, rows: [row, tool] });
  const observed = await f.service.readRun(f.access, "request");
  expect(observed?.skills[0]).toMatchObject({ selected: true, loaded: true, observedUse: false });
  expect(observed?.taskCategory).toBe("unknown");
  f.readCommittedTimeline.mockResolvedValue({
    epoch: "epoch",
    sequence: 2,
    rows: [row, { ...tool, turnId: "foreign-turn" }],
  });
  expect((await f.service.readRun(f.access, "request"))?.skills[0].loaded).toBe(false);
  // An exact host-owned accepted binding supports completed tool rows after the active getter clears.
  f.ports.run = async () => ({
    record,
    nativeRunToken: "canonical-token",
    nativeTurnId: "native-turn",
    taskCategory: null,
    elapsedMs: null,
  });
  f.ports.agents.getSongRunIdentity = () => null;
  f.readCommittedTimeline.mockResolvedValue({ epoch: "epoch", sequence: 2, rows: [row, tool] });
  expect((await f.service.readRun(f.access, "request"))?.skills[0]).toMatchObject({
    selected: true,
    loaded: true,
    observedUse: false,
  });
  f.readCommittedTimeline.mockImplementation(async () => {
    f.ports.run = async () => ({
      record,
      nativeRunToken: "other-token",
      nativeTurnId: "native-turn",
      taskCategory: null,
      elapsedMs: null,
    });
    return { epoch: "epoch", sequence: 2, rows: [row, tool] };
  });
  await expect(f.service.readRun(f.access, "request")).rejects.toThrow(
    "SKILL_EFFECTIVENESS_EVIDENCE_CHANGED",
  );
});
