import { expect, test } from "vitest";
import {
  AgentMemorySessions,
  registerAgentMemoryToolsInScope,
  type AgentMemoryToolPort,
} from "./index.js";
import { AgentMemoryError } from "../../knowledge-and-memory/project-lessons/index.js";
import type { PaseoToolDefinition } from "../../../server/agent/tools/types.js";
import { evidence, memoryFixture } from "./memory.fixture.js";

function setup() {
  const h = memoryFixture();
  const tools = new Map<string, PaseoToolDefinition>();
  let epoch = 1;
  const port: AgentMemoryToolPort = {
    proposals: h.service,
    sessions: new AgentMemorySessions(h.ports.memoryChanges!),
    resolveAccess: async () => h.access,
    resolveSessionId: async () => "session",
    captureOutputGuard: () => {
      const captured = epoch;
      return () => {
        if (epoch !== captured) throw new AgentMemoryError("DENIED");
      };
    },
    search: async () => ({
      matches: [],
      coverage: { status: "unavailable", truncated: false, stale: true },
    }),
  };
  const register = (
    name: string,
    config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
    handler: PaseoToolDefinition["handler"],
  ) => tools.set(name, { name, ...config, handler });
  registerAgentMemoryToolsInScope({ callerAgentId: "agent" }, port, register);
  return {
    ...h,
    tools,
    port,
    register,
    revoke: () => {
      epoch++;
    },
  };
}
const add = {
  requestId: "request",
  evidence: [evidence],
  title: "Preference",
  text: "Show focused diffs.",
};
test("agent tool surface stages only and admits neither approval, consent nor session creation", async () => {
  const h = setup();
  expect([...h.tools.keys()]).toEqual([
    "add_memory",
    "patch_memory",
    "remove_memory",
    "recall_session_memory",
    "search_past_conversations",
  ]);
  const result = await h.tools.get("add_memory")!.handler(add, {});
  expect(result.isError).toBeUndefined();
  expect(h.f.applyCount).toBe(0);
  expect(h.f.state!.memoryProposals).toHaveLength(1);
  expect((await h.tools.get("recall_session_memory")!.handler({}, {})).isError).toBe(true);
});
test("unknown scope IDs, oversized writes, forged original callers and wrong scope resolution fail", async () => {
  const h = setup();
  expect(
    (await h.tools.get("add_memory")!.handler({ ...add, projectId: "other" }, {})).isError,
  ).toBe(true);
  const large = await h.tools.get("add_memory")!.handler({ ...add, text: "x".repeat(4001) }, {});
  expect(large.content[0].text).toContain("Consolidate");
  h.port.resolveAccess = async () => h.owner;
  expect((await h.tools.get("add_memory")!.handler(add, {})).content[0].text).toContain("DENIED");
  h.port.resolveAccess = async () => h.access;
  expect(
    (await h.tools.get("add_memory")!.handler({ ...add, scope: "user" }, {})).content[0].text,
  ).toContain("DENIED");
});
test("queued result retains synchronous authority proof; unknown dependency errors never leak", async () => {
  const h = setup();
  let guard: (() => void) | undefined;
  const result = await h.tools.get("add_memory")!.handler(add, {
    retainOutputGuard: (_result, proof) => {
      guard = proof;
    },
  });
  expect(result.isError).toBeUndefined();
  guard!();
  h.revoke();
  expect(() => guard!()).toThrow("DENIED");
  h.port.resolveAccess = async () => {
    throw Error("private-path secret-token");
  };
  expect((await h.tools.get("add_memory")!.handler(add, {})).content[0].text).toBe(
    "AGENT_MEMORY_UNAVAILABLE",
  );
});
test("unbound catalog calls and voice-only scope have no executing memory tool", async () => {
  const h = setup();
  h.tools.clear();
  registerAgentMemoryToolsInScope({ voiceOnly: true, callerAgentId: "agent" }, h.port, h.register);
  expect(h.tools.size).toBe(0);
  registerAgentMemoryToolsInScope({ agentSchemas: true }, h.port, h.register);
  expect((await h.tools.get("add_memory")!.handler(add, {})).isError).toBe(true);
});
