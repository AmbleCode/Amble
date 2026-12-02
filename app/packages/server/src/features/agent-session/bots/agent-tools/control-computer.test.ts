import { describe, expect, it } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { OwnerApprovalService } from "../owner-approvals/index.js";
import {
  createGrantComputerApplier,
  type ChordsComputerControl,
  type ChordsRuntimeControl,
} from "./control.js";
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

function fixture(options: { granted: boolean; authorized?: (target?: string) => boolean }) {
  const state = { granted: options.granted, revision: options.granted ? 3 : 0 };
  const calls: string[] = [];
  const computer: ChordsComputerControl = {
    status: async () => ({ ...state }),
    revoke: async (_id, expectedRevision) => {
      calls.push(`revoke:${expectedRevision}`);
      state.granted = false;
      state.revision += 1;
    },
    grantHostBrowser: async (_id, expectedRevision) => {
      calls.push(`grant:${expectedRevision}`);
      state.granted = true;
      state.revision += 1;
    },
  };
  const runtime: ChordsRuntimeControl = {
    status: async () => ({ paused: false, revision: 1, updatedAt: 1 }),
    setPaused: async () => ({ paused: true, revision: 2, updatedAt: 2 }),
  };
  const approvals = new OwnerApprovalService({
    appliers: {
      resume_runtime: { currentStamp: async () => "x", apply: async () => {} },
      grant_computer: createGrantComputerApplier(computer),
    },
  });
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async (_caller: string, target?: string) => options.authorized?.(target) ?? true,
    launch: async () => {},
    enroll: async () => {},
    publish: async () => {},
    candidates: async () => ({ agents: [bot, owner] }),
    control: { approvals, runtime, computer },
  } as unknown as BotsAgentToolsPort;
  const tools = (callerAgentId: string) => {
    const map = new Map<string, PaseoToolDefinition>();
    registerBotsAgentToolsInScope({ callerAgentId, agentSchemas: true }, port, (n, c, h) => {
      map.set(n, { name: n, ...c, handler: h });
    });
    return map;
  };
  return { tools, approvals, calls, state };
}

const run = (tool: PaseoToolDefinition | undefined, input: unknown) =>
  tool!.handler(input, {} as never);

describe("Bots computer grant tools", () => {
  it("prepares a grant and applies it only when the owner approves", async () => {
    const f = fixture({ granted: false });
    const tools = f.tools("owner-agent");
    const prepared = await run(tools.get("set_bot_computer_grant"), {
      agentId: "bot-a",
      enabled: true,
    });
    const body = prepared.structuredContent as { status: string; approvalId: string };
    expect(body.status).toBe("awaiting_owner_approval");
    expect(f.state.granted).toBe(false);
    expect(f.calls).toEqual([]);
    const pending = await f.approvals.listPending();
    expect(pending[0]).toMatchObject({
      kind: "grant_computer",
      targetBotId: "bot-a",
      summary: "Let Growth bot use the Bots browser",
    });
    await f.approvals.decide(body.approvalId, "approve");
    expect(f.calls).toEqual(["grant:0"]);
    expect(f.state.granted).toBe(true);
  });

  it("fails the approval if the grant changed after it was prepared", async () => {
    const f = fixture({ granted: false });
    const body = (
      await run(f.tools("owner-agent").get("set_bot_computer_grant"), {
        agentId: "bot-a",
        enabled: true,
      })
    ).structuredContent as { approvalId: string };
    f.state.revision += 1;
    await expect(f.approvals.decide(body.approvalId, "approve")).rejects.toMatchObject({
      code: "OWNER_APPROVAL_STALE",
    });
    expect(f.calls).toEqual([]);
  });

  it("revokes immediately without an approval", async () => {
    const f = fixture({ granted: true });
    const tools = f.tools("owner-agent");
    const result = await run(tools.get("set_bot_computer_grant"), {
      agentId: "bot-a",
      enabled: false,
    });
    expect(result.structuredContent).toMatchObject({ status: "revoked" });
    expect(f.calls).toEqual(["revoke:3"]);
    expect(await f.approvals.listPending()).toEqual([]);
    const again = await run(tools.get("set_bot_computer_grant"), {
      agentId: "bot-a",
      enabled: false,
    });
    expect(again.structuredContent).toEqual({ status: "not_granted" });
  });

  it("reads a bot grant and reports an existing grant instead of preparing", async () => {
    const f = fixture({ granted: true });
    const tools = f.tools("owner-agent");
    const read = await run(tools.get("get_bot_computer"), { agentId: "bot-a" });
    expect(read.structuredContent).toEqual({ agentId: "bot-a", granted: true, revision: 3 });
    const result = await run(tools.get("set_bot_computer_grant"), {
      agentId: "bot-a",
      enabled: true,
    });
    expect(result.structuredContent).toEqual({ status: "already_granted" });
  });

  it("refuses a Bot every computer tool, including for itself", async () => {
    const f = fixture({ granted: false });
    const tools = f.tools("bot-a");
    for (const [name, input] of [
      ["get_bot_computer", { agentId: "bot-a" }],
      ["set_bot_computer_grant", { agentId: "bot-a", enabled: true }],
      ["set_bot_computer_grant", { agentId: "bot-a", enabled: false }],
    ] as const) {
      await expect(run(tools.get(name), input)).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
    }
    expect(f.calls).toEqual([]);
    expect(await f.approvals.listPending()).toEqual([]);
  });

  it("refuses an unauthorized target, a non-bot target and unknown fields", async () => {
    const denied = fixture({ granted: false, authorized: (target) => target !== "bot-a" });
    await expect(
      run(denied.tools("owner-agent").get("set_bot_computer_grant"), {
        agentId: "bot-a",
        enabled: true,
      }),
    ).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
    const f = fixture({ granted: false });
    await expect(
      run(f.tools("owner-agent").get("get_bot_computer"), { agentId: "owner-agent" }),
    ).rejects.toThrow("CHORDS_BOT_NOT_FOUND");
    await expect(
      run(f.tools("owner-agent").get("set_bot_computer_grant"), {
        agentId: "bot-a",
        enabled: true,
        browserId: "x",
      }),
    ).rejects.toThrow("CHORDS_CONTROL_INVALID");
  });

  it("registers the computer tools only when the host supplies computer control", () => {
    const f = fixture({ granted: false });
    expect([...f.tools("owner-agent").keys()]).toEqual(
      expect.arrayContaining(["get_bot_computer", "set_bot_computer_grant"]),
    );
  });
});
