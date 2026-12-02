import { describe, expect, it } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { OwnerApprovalService } from "../owner-approvals/index.js";
import { createBotsComputerPolicyHost } from "../computer-policy/service.js";
import type { ComputerPolicy } from "../computer-policy/evaluator.js";
import type { ChordsComputerControl, ChordsRuntimeControl } from "./control.js";
import { BotsAgentSetupService } from "./setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const bot = {
  agentId: "bot-a",
  title: "Growth bot",
  status: "idle",
  provider: "codex",
  labels: {
    [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
      version: 1,
      dotId: "dot-a",
      name: "A",
      instructions: "x",
      createdAt: 1,
    }),
  },
};
const owner = { agentId: "owner-agent", status: "idle", provider: "claude", labels: {} };
const deny = { effect: "deny" as const, kinds: ["navigate" as const], pattern: "evil.com" };

function fixture() {
  let policy: ComputerPolicy | null = null;
  const store = {
    get: async () => policy,
    set: async (_id: string, next: Omit<ComputerPolicy, "revision">, expected?: number) => {
      if (expected !== undefined && (policy?.revision ?? 0) !== expected)
        throw new Error("CONFLICT");
      policy = { ...next, revision: (policy?.revision ?? 0) + 1 };
      return policy;
    },
  };
  let approvals: OwnerApprovalService;
  const host = createBotsComputerPolicyHost({
    store,
    approvals: { prepare: (input) => approvals.prepare(input) },
  });
  approvals = new OwnerApprovalService({
    appliers: {
      resume_runtime: { currentStamp: async () => "x", apply: async () => {} },
      grant_computer: { currentStamp: async () => "x", apply: async () => {} },
      grant_space: { currentStamp: async () => "x", apply: async () => {} },
      ...host.appliers,
    },
  });
  const computer: ChordsComputerControl = {
    status: async () => ({ granted: true, revision: 1 }),
    revoke: async () => {},
    grantHostBrowser: async () => {},
  };
  const runtime: ChordsRuntimeControl = {
    status: async () => ({ paused: false, revision: 1, updatedAt: 1 }),
    setPaused: async () => ({ paused: true, revision: 2, updatedAt: 2 }),
  };
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    launch: async () => {},
    enroll: async () => {},
    publish: async () => {},
    candidates: async () => ({ agents: [bot, owner] }),
    control: {
      approvals,
      runtime,
      computer,
      computerPolicy: {
        read: (id: string) => store.get().then((value) => (id ? value : null)),
        write: (id: string, next: Omit<ComputerPolicy, "revision">, expected: number) =>
          store.set(id, next, expected),
      },
    },
  } as unknown as BotsAgentToolsPort;
  const tools = (callerAgentId: string) => {
    const map = new Map<string, PaseoToolDefinition>();
    registerBotsAgentToolsInScope({ callerAgentId, agentSchemas: true }, port, (n, c, h) => {
      map.set(n, { name: n, ...c, handler: h });
    });
    return map;
  };
  return { tools, approvals, current: () => policy };
}
const run = (tool: PaseoToolDefinition | undefined, input: unknown) =>
  tool!.handler(input, {} as never);

describe("Bots computer policy tools", () => {
  it("saves a tightening immediately and reads it back", async () => {
    const f = fixture();
    const tools = f.tools("owner-agent");
    const saved = await run(tools.get("set_bot_computer_policy"), {
      agentId: "bot-a",
      expectedRevision: 0,
      policy: { rules: [deny], preview: true, defaultEffect: "deny" },
    });
    expect(saved.structuredContent).toMatchObject({ status: "saved", policy: { revision: 1 } });
    const read = await run(tools.get("get_bot_computer_policy"), { agentId: "bot-a" });
    expect(read.structuredContent).toMatchObject({
      agentId: "bot-a",
      policy: { revision: 1, rules: [deny], preview: true, defaultEffect: "deny" },
    });
  });

  it("only prepares a loosening, and applies it when the owner approves", async () => {
    const f = fixture();
    const tools = f.tools("owner-agent");
    await run(tools.get("set_bot_computer_policy"), {
      agentId: "bot-a",
      expectedRevision: 0,
      policy: { rules: [deny], defaultEffect: "deny" },
    });
    const prepared = await run(tools.get("set_bot_computer_policy"), {
      agentId: "bot-a",
      expectedRevision: 1,
      policy: { rules: [] },
    });
    const body = prepared.structuredContent as { status: string; approvalId: string };
    expect(body.status).toBe("awaiting_owner_approval");
    expect(f.current()?.rules).toEqual([deny]);
    const [row] = await f.approvals.listPending();
    expect(row).toMatchObject({ kind: "computer_policy", targetBotId: "bot-a" });
    expect(row?.summary).toBe("Loosen computer rules for Growth bot");
    await f.approvals.decide(body.approvalId, "approve");
    expect(f.current()).toMatchObject({ revision: 2, rules: [] });
  });

  it("a loosening goes stale if the rules changed after it was prepared", async () => {
    const f = fixture();
    const tools = f.tools("owner-agent");
    await run(tools.get("set_bot_computer_policy"), {
      agentId: "bot-a",
      expectedRevision: 0,
      policy: { rules: [deny], defaultEffect: "deny" },
    });
    const prepared = await run(tools.get("set_bot_computer_policy"), {
      agentId: "bot-a",
      expectedRevision: 1,
      policy: { rules: [] },
    });
    await run(tools.get("set_bot_computer_policy"), {
      agentId: "bot-a",
      expectedRevision: 1,
      policy: { rules: [deny, { ...deny, pattern: "worse.com" }], defaultEffect: "deny" },
    });
    await expect(
      f.approvals.decide(
        (prepared.structuredContent as { approvalId: string }).approvalId,
        "approve",
      ),
    ).rejects.toMatchObject({ code: "OWNER_APPROVAL_STALE" });
    expect(f.current()?.rules).toHaveLength(2);
  });

  it("reports a stale expected revision and rejects invalid rules", async () => {
    const f = fixture();
    const tools = f.tools("owner-agent");
    const conflict = await run(tools.get("set_bot_computer_policy"), {
      agentId: "bot-a",
      expectedRevision: 5,
      policy: { rules: [deny], defaultEffect: "deny" },
    });
    expect(conflict.structuredContent).toEqual({ status: "conflict", revision: 0 });
    await expect(
      run(tools.get("set_bot_computer_policy"), {
        agentId: "bot-a",
        expectedRevision: 0,
        policy: { rules: [{ effect: "deny", kinds: ["navigate"], pattern: "*.com" }] },
      }),
    ).rejects.toThrow("CHORDS_CONTROL_INVALID");
    expect(f.current()).toBeNull();
  });

  it("is not available to a bot", async () => {
    const f = fixture();
    await expect(
      run(f.tools("bot-a").get("set_bot_computer_policy"), {
        agentId: "bot-a",
        expectedRevision: 0,
        policy: { rules: [] },
      }),
    ).rejects.toThrow();
    expect(f.current()).toBeNull();
  });
});
