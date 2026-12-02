import { describe, expect, it, vi } from "vitest";
import { AUTOREVIEW_UNSUPPORTED, createBotAutoReviewPort } from "./autoreview-model";

const target = { serverId: "host", agentId: "bot", dotId: "dot", workspaceId: "ws" };
const result = (over: Record<string, unknown> = {}) => ({
  type: "song_computer_autoreview" as const,
  target,
  outcome: "read" as const,
  mode: "manual" as const,
  enabled: false,
  setting: null,
  models: [],
  guidance: null,
  reading: null,
  replay: null,
  chainOk: true,
  recent: [],
  ...over,
});

describe("auto-review port", () => {
  it("sends the exact new actions and the Owner's choice", async () => {
    const request = vi.fn(async (_body: unknown) => result());
    const port = createBotAutoReviewPort(target, request);
    await port.load();
    await port.enable({
      provider: "claude",
      model: "m",
      guidance: "Ask before money.",
      acknowledgement: "I understand.",
    });
    await port.disable();
    await port.killAll();
    await port.checkGuidance("Ask before money.");
    await port.saveGuidance("Ask before money.");
    await port.replay(5);
    expect(request.mock.calls.map(([body]) => body)).toEqual([
      { action: "autoreview_read", ...target },
      {
        action: "autoreview_enable",
        ...target,
        provider: "claude",
        model: "m",
        guidance: "Ask before money.",
        acknowledgement: "I understand.",
      },
      { action: "autoreview_disable", ...target },
      { action: "autoreview_kill", ...target },
      { action: "autoreview_guidance_check", ...target, text: "Ask before money." },
      { action: "autoreview_guidance_save", ...target, text: "Ask before money." },
      { action: "autoreview_replay", ...target, limit: 5 },
    ]);
  });

  it("keeps Manual and the warnings from a new host", async () => {
    const port = createBotAutoReviewPort(target, async () => result());
    await expect(port.load()).resolves.toMatchObject({ mode: "manual", enabled: false });
  });

  it("a previous-release result shape is unsupported rather than misread", async () => {
    const legacy = {
      type: "song_computer_autoreview" as const,
      target,
      outcome: "read" as const,
      signedOff: false,
      setting: null,
      shadow: null,
      used: null,
      recent: [],
    };
    const port = createBotAutoReviewPort(target, async () => legacy);
    await expect(port.load()).rejects.toThrow(AUTOREVIEW_UNSUPPORTED);
  });

  it("an older host's own failure reads as unsupported; a coded failure keeps its code", async () => {
    for (const message of ["Invalid message", "Unknown request type"])
      await expect(
        createBotAutoReviewPort(target, async () => {
          throw new Error(message);
        }).load(),
      ).rejects.toThrow(AUTOREVIEW_UNSUPPORTED);
    await expect(
      createBotAutoReviewPort(target, async () => {
        throw new Error("SONG_COMPUTER_DENIED");
      }).load(),
    ).rejects.toThrow("SONG_COMPUTER_DENIED");
    await expect(
      createBotAutoReviewPort(target, async () => {
        throw new Error("socket exploded with a secret");
      }).load(),
    ).rejects.toThrow("SONG_COMPUTER_UNAVAILABLE");
  });
});
