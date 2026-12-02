import { describe, expect, it, vi } from "vitest";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import {
  createAgentEngineeringToolService,
  registerAgentEngineeringToolsInScope,
} from "./index.js";
import type { TaskContextCandidate } from "../../agent-session/task-context/index.js";
import type { EngineeringWorkspaceAccess } from "../agent-engineering-session/index.js";
const packet = {
  objective: "Fix reconnect",
  ownedArea: "transport",
  knownFiles: ["src/connect.ts"],
  decisions: ["Retain drafts"],
  evidenceNeeded: ["current transport decision"],
};
function fixture() {
  let allowed = true,
    revision = "r1",
    cancelDuringRead: (() => void) | null = null;
  const access = {
    root: "/approved-project",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "worker",
    current: () => allowed,
    authorize: async () => allowed,
  };
  const catalog: TaskContextCandidate[] = [
    {
      id: "react",
      kind: "skill",
      title: "React conventions",
      revision: "skill-r1",
      scope: "project",
      description: "Reconnect rules",
      content: "Keep drafts",
    },
  ];
  const resolveAccess = vi.fn(async () => access);
  const lexical = vi.fn(async () => {
    cancelDuringRead?.();
    return [{ path: "src/connect.ts", line: 8, revision, text: "reconnect retains drafts" }];
  });
  const validate = vi.fn(
    async (_access: EngineeringWorkspaceAccess, results: readonly { revision: string }[]) => {
      if (results.some((item) => item.revision !== revision))
        throw new Error("WORKER_RETRIEVAL_SOURCE_CHANGED");
    },
  );
  const service = createAgentEngineeringToolService({
    resolveAccess,
    sources: {
      metadata: async () => catalog.map(({ content: _content, ...row }) => row),
      readSelected: async (_scope, ids) => catalog.filter((item) => ids.includes(item.id)),
      search: { lexical },
      validate,
    },
  });
  const tools = new Map<string, PaseoToolDefinition>();
  registerAgentEngineeringToolsInScope(
    { callerAgentId: "worker" },
    service,
    (name, config, handler) => {
      tools.set(name, { name, ...config, handler });
    },
  );
  return {
    tools,
    service,
    access,
    resolveAccess,
    lexical,
    validate,
    revoke: () => {
      allowed = false;
    },
    edit: () => {
      revision = "r2";
    },
    duringRead: (fn: () => void) => {
      cancelDuringRead = fn;
    },
  };
}
describe("delegated worker context tools", () => {
  it("registers only scoped read/refinement actions without root, grant, config or write inputs", async () => {
    const f = fixture();
    const retrieval = f.tools.get("worker_retrieval")!;
    for (const raw of [
      { action: "start", packet, root: "/other" },
      { action: "index" },
      { action: "review" },
      { action: "configure" },
      { action: "start", packet, projectId: "other" },
    ]) {
      expect(await retrieval.handler(raw, {})).toMatchObject({
        isError: true,
        structuredContent: { code: "AGENT_ENGINEERING_INVALID" },
      });
    }
    expect(f.resolveAccess).not.toHaveBeenCalled();
    expect([...f.tools.keys()]).toEqual(["task_context", "worker_retrieval"]);
    f.service.dispose();
  });
  it("prepares worker context and returns exact current bounded citations and missing dependencies", async () => {
    const f = fixture();
    const tool = f.tools.get("worker_retrieval")!;
    const started = await tool.handler({ action: "start", packet }, {});
    const id = (started.structuredContent as { report: { id: string } }).report.id;
    let guard!: () => void;
    const result = await tool.handler(
      { action: "round", id, query: "reconnect", channels: ["lexical", "semantic"] },
      {
        retainOutputGuard: (_result, current) => {
          guard = current;
        },
      },
    );
    expect(result).toMatchObject({
      structuredContent: {
        action: "retrieval.round",
        report: {
          scope: { projectId: "project", workspaceId: "workspace", agentId: "worker" },
          results: [{ path: "src/connect.ts", line: 8, revision: "r1", channel: "lexical" }],
          missingDependencies: expect.arrayContaining([
            expect.objectContaining({ requirement: "semantic search" }),
          ]),
        },
      },
    });
    expect(f.resolveAccess).toHaveBeenCalledWith("worker");
    expect(() => guard()).not.toThrow();
    expect(() => guard()).not.toThrow();
    f.revoke();
    expect(() => guard()).toThrow("AGENT_ENGINEERING_DENIED");
    f.service.dispose();
  });
  it("retains real context plans across calls and revalidates before resolving them", async () => {
    const f = fixture();
    const tool = f.tools.get("task_context")!;
    const prepared = await tool.handler(
      {
        action: "prepare",
        request: {
          objective: "Reconnect rules",
          selectedIds: ["react"],
          excludedIds: [],
          mode: "manual",
        },
      },
      {},
    );
    const planId = (prepared.structuredContent as { plan: { id: string } }).plan.id;
    const used = await tool.handler({ action: "use", planId }, {});
    expect(used).toMatchObject({
      structuredContent: { action: "context.use", text: expect.stringContaining("Keep drafts") },
    });
    expect(f.lexical).not.toHaveBeenCalled();
    f.service.dispose();
  });
  it("suppresses cancellation or revoked access during retrieval and validates source changes", async () => {
    const f = fixture();
    const tool = f.tools.get("worker_retrieval")!;
    const started = await tool.handler({ action: "start", packet }, {});
    const id = (started.structuredContent as { report: { id: string } }).report.id;
    const controller = new AbortController();
    f.duringRead(() => controller.abort());
    expect(
      await tool.handler(
        { action: "round", id, query: "reconnect", channels: ["lexical"] },
        { signal: controller.signal },
      ),
    ).toMatchObject({ isError: true, structuredContent: { code: "AGENT_ENGINEERING_DENIED" } });
    f.duringRead(() => {});
    f.edit();
    expect(
      await tool.handler({ action: "finish", id, unresolved: ["missing transport decision"] }, {}),
    ).toMatchObject({
      isError: true,
      structuredContent: { code: "WORKER_RETRIEVAL_SOURCE_CHANGED" },
    });
    f.service.dispose();
  });
  it("rejects caller spoofing, result tampering and output after disposal", async () => {
    const f = fixture();
    await expect(
      f.service.execute("another-worker", { action: "retrieval.start", packet }),
    ).rejects.toThrow("AGENT_ENGINEERING_DENIED");
    const output = await f.service.execute("worker", { action: "retrieval.start", packet });
    output.result.structuredContent = { action: "retrieval.start", report: "altered" };
    expect(() => output.assertCurrent()).toThrow("AGENT_ENGINEERING_DENIED");
    const fresh = await f.service.execute("worker", { action: "retrieval.start", packet });
    f.service.dispose();
    expect(() => fresh.assertCurrent()).toThrow("AGENT_ENGINEERING_DENIED");
  });
  it("keeps voice and non-agent catalogs absent; schema-only execution never resolves authority", async () => {
    const f = fixture();
    const register = vi.fn();
    registerAgentEngineeringToolsInScope({}, f.service, register);
    registerAgentEngineeringToolsInScope(
      { callerAgentId: "worker", voiceOnly: true },
      f.service,
      register,
    );
    registerAgentEngineeringToolsInScope({ callerAgentId: "worker" }, undefined, register);
    expect(register).not.toHaveBeenCalled();
    let handler!: PaseoToolDefinition["handler"];
    registerAgentEngineeringToolsInScope(
      { agentSchemas: true },
      f.service,
      (_name, _config, value) => {
        handler = value;
      },
    );
    expect(await handler({ action: "start", packet }, {})).toMatchObject({
      isError: true,
      structuredContent: { code: "AGENT_ENGINEERING_DENIED" },
    });
    expect(f.resolveAccess).not.toHaveBeenCalled();
    f.service.dispose();
  });
});
