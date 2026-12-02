import { describe, expect, it } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { OwnerApprovalService } from "../owner-approvals/index.js";
import { createResumeRuntimeApplier, type ChordsRuntimeControl } from "./control.js";
import { BotsAgentSetupService } from "./setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const bot = {
  agentId: "bot-a",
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

function fixture(initiallyPaused: boolean) {
  const state = { paused: initiallyPaused, revision: 4, updatedAt: 1 };
  const calls: string[] = [];
  const runtime: ChordsRuntimeControl = {
    status: async () => ({ ...state }),
    setPaused: async ({ paused, expectedRevision }) => {
      calls.push(`set:${paused}:${expectedRevision}`);
      if (expectedRevision !== state.revision) throw new Error("SONG_RUNTIME_CONFLICT");
      state.paused = paused;
      state.revision += 1;
      return { ...state };
    },
  };
  const approvals = new OwnerApprovalService({
    appliers: {
      resume_runtime: createResumeRuntimeApplier(runtime),
      grant_computer: {
        currentStamp: async () => "none",
        apply: async () => {},
      },
    },
  });
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    launch: async () => {},
    enroll: async () => {},
    publish: async () => {},
    candidates: async () => ({ agents: [bot, owner] }),
    control: { approvals, runtime },
  } as unknown as BotsAgentToolsPort;
  const tools = (callerAgentId: string) => {
    const map = new Map<string, PaseoToolDefinition>();
    registerBotsAgentToolsInScope(
      { callerAgentId, agentSchemas: true },
      port,
      (name, config, h) => {
        map.set(name, { name, ...config, handler: h });
      },
    );
    return map;
  };
  return { tools, approvals, calls, state };
}

const run = (tool: PaseoToolDefinition | undefined, input: unknown) =>
  tool!.handler(input, {} as never);

describe("Chords runtime control tools", () => {
  it("lets an owner agent read status and pause immediately", async () => {
    const f = fixture(false);
    const tools = f.tools("owner-agent");
    expect((await run(tools.get("get_bots_runtime"), {})).structuredContent).toMatchObject({
      paused: false,
    });
    const paused = await run(tools.get("set_bots_runtime_paused"), { paused: true });
    expect(paused.structuredContent).toMatchObject({ status: "paused", paused: true });
    const again = await run(tools.get("set_bots_runtime_paused"), { paused: true });
    expect(again.structuredContent).toEqual({ status: "already_paused" });
  });

  it("only prepares a resume and applies it once the owner approves", async () => {
    const f = fixture(true);
    const tools = f.tools("owner-agent");
    const prepared = await run(tools.get("set_bots_runtime_paused"), { paused: false });
    const body = prepared.structuredContent as { status: string; approvalId: string };
    expect(body.status).toBe("awaiting_owner_approval");
    expect(f.state.paused).toBe(true);
    expect(f.calls).toEqual([]);

    const pending = await run(tools.get("get_bots_approval"), { approvalId: body.approvalId });
    expect(pending.structuredContent).toMatchObject({ outcome: "pending" });

    await f.approvals.decide(body.approvalId, "approve");
    expect(f.state.paused).toBe(false);
    const done = await run(tools.get("get_bots_approval"), { approvalId: body.approvalId });
    expect(done.structuredContent).toMatchObject({ outcome: "approved" });
  });

  it("fails the approval if the runtime changed after it was prepared", async () => {
    const f = fixture(true);
    const tools = f.tools("owner-agent");
    const body = (await run(tools.get("set_bots_runtime_paused"), { paused: false }))
      .structuredContent as { approvalId: string };
    f.state.revision += 1;
    await expect(f.approvals.decide(body.approvalId, "approve")).rejects.toMatchObject({
      code: "OWNER_APPROVAL_STALE",
    });
    expect(f.state.paused).toBe(true);
  });

  it("refuses a Chords bot every one of these tools", async () => {
    const f = fixture(true);
    const tools = f.tools("bot-a");
    for (const [name, input] of [
      ["get_bots_runtime", {}],
      ["set_bots_runtime_paused", { paused: false }],
      ["get_bots_approval", { approvalId: "x" }],
    ] as const) {
      await expect(run(tools.get(name), input)).rejects.toThrow("SONG_AGENT_SETUP_DENIED");
    }
    expect(f.calls).toEqual([]);
    expect(await f.approvals.listPending()).toEqual([]);
  });

  it("lets an agent read only the requests it prepared", async () => {
    const f = fixture(true);
    const body = (
      await run(f.tools("owner-agent").get("set_bots_runtime_paused"), { paused: false })
    ).structuredContent as { approvalId: string };
    const other = new Map<string, PaseoToolDefinition>();
    const port = {
      service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
      authorize: async () => true,
      launch: async () => {},
      enroll: async () => {},
      publish: async () => {},
      candidates: async () => ({
        agents: [{ agentId: "second", status: "idle", provider: "claude", labels: {} }],
      }),
      control: {
        approvals: f.approvals,
        runtime: { status: async () => ({ ...f.state }), setPaused: async () => f.state },
      },
    } as unknown as BotsAgentToolsPort;
    registerBotsAgentToolsInScope(
      { callerAgentId: "second", agentSchemas: true },
      port,
      (n, c, h) => other.set(n, { name: n, ...c, handler: h }),
    );
    await expect(
      run(other.get("get_bots_approval"), { approvalId: body.approvalId }),
    ).rejects.toThrow("OWNER_APPROVAL_DENIED");
  });

  it("has no tool that approves or declines", () => {
    const names = [...fixture(true).tools("owner-agent").keys()];
    expect(names.filter((name) => /approve|decline/.test(name))).toEqual([]);
  });

  it("rejects unknown fields and voice-only registration", async () => {
    const f = fixture(false);
    await expect(
      run(f.tools("owner-agent").get("set_bots_runtime_paused"), { paused: true, botId: "x" }),
    ).rejects.toThrow("CHORDS_CONTROL_INVALID");
  });
});
