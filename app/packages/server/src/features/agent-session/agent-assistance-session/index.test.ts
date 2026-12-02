import { describe, expect, it, vi } from "vitest";
import { SessionAuthorization } from "../../../server/authorization/index.js";
import { createAgentAssistanceSession, type AgentAssistanceSessionDependencies } from "./index.js";

const request = {
  type: "workspace.semantic_search.request",
  requestId: "request",
  agentId: "agent",
  workspaceId: "workspace",
  cwd: "C:/approved",
  input: { action: "search", query: "revocation" },
} as const;
const result = {
  status: "ready",
  enabled: true,
  indexedFiles: 1,
  chunks: 1,
  skipped: 0,
  limited: false,
} as const;
const selection = { provider: "codex", model: "gpt-6.1-sol" };
function fixture() {
  let allowed = true;
  let configure = true;
  const access = {
    root: request.cwd,
    projectId: "project",
    authorize: async () => allowed,
    current: () => allowed,
  };
  const execute = vi.fn(async () => result);
  const emit = vi.fn();
  const deps: AgentAssistanceSessionDependencies = {
    semantic: {
      service: {
        execute,
        assertResponseCurrent: async (retained) => {
          if (!(await retained?.authorize())) throw new Error("SEMANTIC_SEARCH_DENIED");
        },
        dispose: async () => {},
      },
      resolveAccess: async () => access,
    },
    authorizeSemantic: async () => (allowed ? access : null),
    canConfigure: () => configure,
    emit,
  };
  return {
    session: createAgentAssistanceSession(deps),
    execute,
    emit,
    access,
    revoke: () => {
      allowed = false;
    },
    disallowConfiguration: () => {
      configure = false;
    },
  };
}
describe("agent assistance transport", () => {
  it("blocks viewers in both directions and retains distinct refinement owner authority", () => {
    const viewer = new SessionAuthorization(["workspace.read"], true);
    expect(viewer.allowsInbound(request)).toBe(false);
    expect(
      viewer.allowsOutbound({
        type: "workspace.semantic_search.response",
        payload: { ...request, result },
      }),
    ).toBe(false);
    expect(
      new SessionAuthorization(["workspace.write"]).allowsInbound({
        type: "composer.refine.request",
        requestId: "refine",
        input: { cwd: request.cwd, workspaceId: "workspace", selection, text: "draft" },
      }),
    ).toBe(false);
  });
  it("denies source operations before dispatch and owner-only mutations before indexing", async () => {
    const f = fixture();
    f.revoke();
    await f.session.handle(request);
    expect(f.execute).not.toHaveBeenCalled();
    expect(f.emit.mock.calls[0]?.[0].payload.code).toBe("SEMANTIC_SEARCH_DENIED");
    const g = fixture();
    g.disallowConfiguration();
    await g.session.handle({ ...request, input: { action: "index" } });
    expect(g.execute).not.toHaveBeenCalled();
  });
  it("rechecks access before emitting source data", async () => {
    const f = fixture();
    f.execute.mockImplementation(async () => {
      f.revoke();
      return result;
    });
    await f.session.handle(request);
    expect(f.emit).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "workspace.semantic_search.response" }),
    );
    expect(f.emit.mock.calls[0]?.[0].payload.code).toBe("SEMANTIC_SEARCH_DENIED");
  });
  it("does not emit after source disconnect or feature disposal", async () => {
    const f = fixture();
    const controller = new AbortController();
    f.execute.mockImplementation(async () => {
      controller.abort();
      return result;
    });
    await f.session.handle(request, controller.signal);
    expect(f.emit).not.toHaveBeenCalled();
    const g = fixture();
    g.session.dispose();
    await g.session.handle(request);
    expect(g.execute).not.toHaveBeenCalled();
    expect(g.emit).not.toHaveBeenCalled();
  });
  it("final synchronous consumption refuses missing current-scope authority", async () => {
    const f = fixture();
    await f.session.handle(request);
    const response = f.emit.mock.calls[0]![0];
    expect(await f.session.authorizeSemanticReply(response)).toBe(true);
    Reflect.deleteProperty(f.access, "current");
    expect(f.session.consumeSemanticReply(response)).toBe(false);
    expect(f.session.consumeSemanticReply(response)).toBe(false);
  });
  it("answers a retired refinement request with a typed error and runs nothing", async () => {
    const f = fixture();
    await f.session.handle({
      type: "composer.refine.request",
      requestId: "refine",
      input: { cwd: request.cwd, workspaceId: request.workspaceId, selection, text: "draft" },
    });
    expect(f.execute).not.toHaveBeenCalled();
    expect(f.emit).toHaveBeenCalledWith({
      type: "composer.refine.response",
      payload: {
        requestId: "refine",
        workspaceId: "workspace",
        text: null,
        error: "PROMPT_REFINEMENT_RETIRED",
      },
    });
    await f.session.handle({
      type: "composer.refine.cancel",
      requestId: "refine",
      workspaceId: "workspace",
    });
    expect(f.emit).toHaveBeenCalledTimes(1);
  });
});
