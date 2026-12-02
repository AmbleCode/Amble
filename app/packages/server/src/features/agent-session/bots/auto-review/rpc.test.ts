import { describe, expect, test } from "vitest";
import type { SongComputerAutoReviewRequest } from "@getpaseo/protocol/song-computer";
import { createBotsAutoReviewRpc, type BotsAutoReviewRpcAccess } from "./rpc.js";
import type { BotsAutoReviewService } from "./service.js";
import type { ReviewStatus } from "./contracts.js";

const target = { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" };
const status: ReviewStatus = {
  mode: "manual",
  enabled: false,
  setting: null,
  models: [{ provider: "claude", model: "m", label: "Claude · M" }],
  guidance: null,
  chainOk: true,
  recent: [],
};

function fake() {
  const calls: string[] = [];
  const service: BotsAutoReviewService = {
    async review() {
      throw new Error("not used");
    },
    async noteOwnerAnswer() {},
    async status() {
      return status;
    },
    async enable(input) {
      calls.push(`enable:${input.provider}/${input.model}`);
      return status;
    },
    async disable() {
      calls.push("disable");
      return status;
    },
    async kill() {
      calls.push("kill");
      return status;
    },
    async checkGuidance() {
      calls.push("check");
      return { ok: true, summary: "Ask.", explanation: "", error: null };
    },
    async saveGuidance(text) {
      calls.push("save");
      return {
        guidance: { text, revision: 1 },
        reading: { ok: true, summary: "Ask.", explanation: "", error: null },
      };
    },
    async replay() {
      calls.push("replay");
      return {
        sample: 0,
        reviewed: 0,
        agreed: 0,
        letThroughDenied: 0,
        askedAllowed: 0,
        deniedAllowed: 0,
        unreviewed: 0,
        rows: [],
      };
    },
  };
  return { service, calls };
}

const owner: BotsAutoReviewRpcAccess = {
  ownerId: "owner",
  callerId: "owner",
  actor: "owner",
  authorize: async () => true,
};

function rpc(service: BotsAutoReviewService, scope = true) {
  return createBotsAutoReviewRpc({
    serverId: "host",
    service,
    async scope() {
      return scope ? { dotId: "dot", workspaceId: "workspace" } : null;
    },
  });
}

describe("auto-review RPC", () => {
  test("an agent, a Viewer and an unauthorized caller are refused before the service", async () => {
    const { service, calls } = fake();
    const request = { action: "autoreview_read", ...target } as SongComputerAutoReviewRequest;
    for (const access of [
      { ...owner, actor: "agent" as const },
      { ...owner, ownerId: "viewer" },
      { ...owner, authorize: async () => false },
    ])
      await expect(rpc(service).execute(access, request)).rejects.toThrow("SONG_COMPUTER_DENIED");
    expect(calls).toEqual([]);
  });

  test("a different Bot scope is refused before the service", async () => {
    const { service, calls } = fake();
    const request = { action: "autoreview_read", ...target } as SongComputerAutoReviewRequest;
    await expect(rpc(service, false).execute(owner, request)).rejects.toThrow(
      "SONG_COMPUTER_DENIED",
    );
    expect(calls).toEqual([]);
  });

  test("a previous-release enable does not enable anything and gets the legacy shape", async () => {
    const { service, calls } = fake();
    const request = {
      action: "autoreview_enable",
      ...target,
      maxPerHour: 5,
      maxPerDay: 20,
    } as SongComputerAutoReviewRequest;
    const result = await rpc(service).execute(owner, request);
    expect(result).toMatchObject({ signedOff: false, setting: null, shadow: null, used: null });
    expect("mode" in result).toBe(false);
    expect(calls).toEqual([]);
  });

  test("a previous-release kill still turns smart review off", async () => {
    const { service, calls } = fake();
    const request = { action: "autoreview_kill", ...target } as SongComputerAutoReviewRequest;
    await rpc(service).execute(owner, request);
    expect(calls).toEqual(["kill"]);
  });

  test("a new enable and a guidance check reach the service and return manual by default", async () => {
    const { service, calls } = fake();
    const first = await rpc(service).execute(owner, {
      action: "autoreview_enable",
      ...target,
      provider: "claude",
      model: "m",
      acknowledgement: "I understand.",
    } as SongComputerAutoReviewRequest);
    expect(first).toMatchObject({ mode: "manual", enabled: false, setting: null });
    expect(calls).toEqual(["enable:claude/m"]);
    const second = await rpc(service).execute(owner, {
      action: "autoreview_guidance_check",
      ...target,
      text: "Ask before money.",
    } as SongComputerAutoReviewRequest);
    expect(second).toMatchObject({
      outcome: "guidance_checked",
      reading: { ok: true },
    });
    expect(calls).toEqual(["enable:claude/m", "check"]);
  });
});
