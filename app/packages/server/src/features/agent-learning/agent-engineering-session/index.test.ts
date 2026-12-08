import { describe, expect, it, vi } from "vitest";
import type {
  AgentEngineeringRequest,
  AgentEngineeringResponse,
} from "@getpaseo/protocol/agent-engineering";
import { createAgentEngineeringSession, type EngineeringWorkspaceAccess } from "./index.js";
import type { EngineeringRuntimeResult } from "../agent-engineering-runtime/index.js";

const request: AgentEngineeringRequest = {
  type: "workspace.engineering.request",
  requestId: "request",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "agent",
  cwd: "/project",
  input: {
    action: "context.prepare",
    request: {
      objective: "Review UI",
      selectedIds: ["ui"],
      excludedIds: [],
      mode: "manual",
    },
  },
};
function fixture() {
  let allowed = true;
  let revision = "first";
  let catalogReads = 0;
  let catalogGate: Promise<void> | null = null;
  const responses: AgentEngineeringResponse[] = [];
  const access = {
    root: "/project",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
    current: () => allowed,
    authorize: async () => allowed,
  };
  const session = createAgentEngineeringSession({
    authorize: async () => (allowed ? access : null),
    catalog: async () => {
      catalogReads++;
      if (catalogGate) await catalogGate;
      return [
        {
          id: "ui",
          kind: "skill",
          title: "UI",
          description: "UI review",
          revision,
          scope: "project",
          content: "Review the affected UI",
        },
      ];
    },
    search: {},
    validate: async () => undefined,
    emit: (response) => responses.push(response),
  });
  return {
    session,
    responses,
    revoke() {
      allowed = false;
    },
    edit() {
      revision = "second";
    },
    reads: () => catalogReads,
    holdCatalog() {
      let release!: () => void;
      catalogGate = new Promise<void>((resolve) => {
        release = resolve;
      });
      return release;
    },
  };
}
describe("agent engineering session", () => {
  it("delivers a real prepared plan once through source revalidation", async () => {
    const f = fixture();
    await f.session.handle(request);
    expect(f.responses).toHaveLength(1);
    const response = f.responses[0]!;
    expect(response.payload.result.action).toBe("context.prepare");
    expect(await f.session.authorizeReply(response)).toBe(true);
    expect(await f.session.consumeReply(response)).toBe(true);
    expect(await f.session.consumeReply(response)).toBe(false);
    f.session.dispose();
  });
  it("denies before reading a catalog after revocation", async () => {
    const f = fixture();
    f.revoke();
    await expect(f.session.handle(request)).rejects.toThrow("AGENT_ENGINEERING_DENIED");
    expect(f.reads()).toBe(0);
    expect(f.responses).toEqual([]);
    f.session.dispose();
  });
  it("withholds changed selected source between preparation and delivery", async () => {
    const f = fixture();
    await f.session.handle(request);
    f.edit();
    expect(await f.session.authorizeReply(f.responses[0]!)).toBe(false);
    expect(await f.session.consumeReply(f.responses[0]!)).toBe(false);
    f.session.dispose();
  });
  it("withholds a previously admitted reply after revocation", async () => {
    const f = fixture();
    await f.session.handle(request);
    expect(await f.session.authorizeReply(f.responses[0]!)).toBe(true);
    f.revoke();
    expect(await f.session.consumeReply(f.responses[0]!)).toBe(false);
    f.session.dispose();
  });
  it("disposal prevents further reads and old response delivery", async () => {
    const f = fixture();
    await f.session.handle(request);
    f.session.dispose();
    expect(await f.session.authorizeReply(f.responses[0]!)).toBe(false);
    await expect(f.session.handle(request)).rejects.toThrow("AGENT_ENGINEERING_UNAVAILABLE");
  });
  it("rejects payload tampering before authorization and after admission", async () => {
    const before = fixture();
    await before.session.handle(request);
    before.responses[0]!.payload.agentId = "other-agent";
    expect(await before.session.authorizeReply(before.responses[0]!)).toBe(false);
    expect(await before.session.consumeReply(before.responses[0]!)).toBe(false);
    before.session.dispose();
    const after = fixture();
    await after.session.handle(request);
    expect(await after.session.authorizeReply(after.responses[0]!)).toBe(true);
    after.responses[0]!.payload.cwd = "/another-project";
    expect(await after.session.consumeReply(after.responses[0]!)).toBe(false);
    after.session.dispose();
  });
  it("allows one source-validation admission and rejects tampering during the await", async () => {
    const f = fixture();
    await f.session.handle(request);
    const response = f.responses[0]!;
    const release = f.holdCatalog();
    const first = f.session.authorizeReply(response);
    expect(await f.session.authorizeReply(response)).toBe(false);
    response.payload.requestId = "altered-during-validation";
    release();
    expect(await first).toBe(false);
    expect(await f.session.consumeReply(response)).toBe(false);
    f.session.dispose();
  });
  it("does not reuse an old group to bypass fresh admission denial", async () => {
    let fresh = true;
    const response: AgentEngineeringResponse[] = [];
    const access = {
      root: "/project",
      projectId: "project",
      workspaceId: "workspace",
      agentId: "agent",
      current: () => true,
      authorize: async () => true,
    };
    const session = createAgentEngineeringSession({
      authorize: async () => {
        const admitted = fresh;
        return { ...access, authorize: async () => admitted };
      },
      catalog: async () => [
        {
          id: "ui",
          kind: "skill",
          title: "UI",
          description: "review",
          revision: "r1",
          scope: "project",
          content: "guidance",
        },
      ],
      search: {},
      validate: async () => {},
      emit: (value) => response.push(value),
    });
    await session.handle(request);
    fresh = false;
    await expect(session.handle({ ...request, requestId: "denied-followup" })).rejects.toThrow(
      "AGENT_ENGINEERING_DENIED",
    );
    expect(response).toHaveLength(1);
    session.dispose();
  });
  it("binds runtime guards to the original owner result across protocol validation and group reuse", async () => {
    let current = true;
    const ownerResult = { action: "run.inspect" as const, record: null };
    const runtime = {
      execute: vi.fn(async () => ownerResult),
      assertResponseCurrent: vi.fn(async (value: EngineeringRuntimeResult) => {
        expect(value).toBe(ownerResult);
      }),
      responseCurrent: vi.fn(
        async (value: EngineeringRuntimeResult) => value === ownerResult && current,
      ),
      dispose: vi.fn(),
    };
    const factory = vi.fn(() => runtime);
    const responses: AgentEngineeringResponse[] = [];
    const access = {
      root: "/project",
      projectId: "project",
      workspaceId: "workspace",
      agentId: "agent",
      current: () => true,
      authorize: async () => true,
    };
    const session = createAgentEngineeringSession({
      authorize: async () => access,
      runtime: factory,
      search: {},
      validate: async () => {},
      emit: (response) => responses.push(response),
    });
    await session.handle({ ...request, input: { action: "run.inspect" } });
    expect(await session.authorizeReply(responses[0]!)).toBe(true);
    current = false;
    expect(await session.consumeReply(responses[0]!)).toBe(false);
    current = true;
    await session.handle({ ...request, requestId: "again", input: { action: "run.inspect" } });
    expect(factory).toHaveBeenCalledTimes(1);
    expect(await session.authorizeReply(responses[1]!)).toBe(true);
    expect(await session.consumeReply(responses[1]!)).toBe(true);
    session.dispose();
    expect(runtime.dispose).toHaveBeenCalledTimes(1);
  });
  it("requires canonical lesson freshness before execution and suppresses withdrawn queued results", async () => {
    let current = true;
    const lessons = vi.fn(async () => ({
      type: "lessons" as const,
      lessons: [],
      memoryEnabled: true,
    }));
    const access = {
      root: "/project",
      projectId: "project",
      workspaceId: "workspace",
      agentId: "agent",
      current: () => true,
      authorize: async () => true,
    };
    const responses: AgentEngineeringResponse[] = [];
    const base = {
      authorize: async () => access,
      lessons,
      search: {},
      validate: async () => {},
      emit: (response: AgentEngineeringResponse) => responses.push(response),
    };
    const missing = createAgentEngineeringSession(base);
    const lessonRequest = {
      ...request,
      input: { action: "project.lessons" as const, request: { action: "list" as const } },
    };
    await expect(missing.handle(lessonRequest)).rejects.toThrow("PROJECT_LESSONS_UNAVAILABLE");
    expect(lessons).not.toHaveBeenCalled();
    missing.dispose();
    const checked = createAgentEngineeringSession({
      ...base,
      assertLessonsCurrent: async () => {
        if (!current) throw new Error("PROJECT_LESSONS_EVIDENCE_CHANGED");
      },
    });
    await checked.handle(lessonRequest);
    current = false;
    expect(await checked.authorizeReply(responses[0]!)).toBe(false);
    expect(await checked.consumeReply(responses[0]!)).toBe(false);
    checked.dispose();
  });
  it("re-resolves exact selected host evidence and refuses source edits before egress", async () => {
    let revision = "r1";
    const access = {
      root: "/project",
      projectId: "project",
      workspaceId: "workspace",
      agentId: "agent",
      current: () => true,
      authorize: async () => true,
    };
    const responses: AgentEngineeringResponse[] = [];
    async function readEvidence(
      _access: EngineeringWorkspaceAccess,
      selection: { conversationId: string; messageIds: string[] },
    ) {
      return selection.messageIds.map((messageId) => ({
        id: `${selection.conversationId}:${messageId}`,
        projectId: "project",
        conversationId: selection.conversationId,
        provider: "codex",
        messageId,
        revision,
        sourceRevision: null,
        resultRevision: null,
        kind: "user-correction" as const,
      }));
    }
    const evidence = vi.fn(readEvidence);
    const session = createAgentEngineeringSession({
      authorize: async () => access,
      selectedEvidence: evidence,
      search: {},
      validate: async () => {},
      emit: (response) => responses.push(response),
    });
    await session.handle({
      ...request,
      input: {
        action: "project.evidence",
        conversationId: "conversation",
        messageIds: ["message"],
      },
    });
    expect(evidence).toHaveBeenCalledWith(access, {
      conversationId: "conversation",
      messageIds: ["message"],
    });
    revision = "r2";
    expect(await session.authorizeReply(responses[0]!)).toBe(false);
    expect(await session.consumeReply(responses[0]!)).toBe(false);
    session.dispose();
  });
});
