import { describe, expect, it } from "vitest";
import { updateAgentCommand } from "../../../../server/agent/lifecycle-command.js";
import {
  BOT_CALL_REQUEST_LABEL,
  BotCallRequestService,
  CALL_REQUEST_DAILY_MAX,
  CALL_REQUEST_MIN_GAP_MS,
  CALL_REQUEST_RING_MS,
  type CallRequestPorts,
} from "./index.js";

function harness(overrides: Partial<CallRequestPorts> = {}) {
  let now = 1_800_000_000_000;
  const labels = new Map<string, string | null>();
  const notices: string[] = [];
  const service = new BotCallRequestService({
    authorize: async () => true,
    resolveConversation: async (agentId) => ({ conversationId: agentId, ownerVisible: true }),
    writeLabel: async (conversationId, value) => {
      labels.set(conversationId, value);
    },
    notice: async (_conversationId, text) => {
      notices.push(text);
    },
    now: () => now,
    ...overrides,
  });
  return {
    service,
    labels,
    notices,
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

describe("request_call", () => {
  it("writes an expiring label on the Bot's own conversation and a visible notice", async () => {
    const h = harness();
    const result = await h.service.requestCall("bot-1", { reason: "The build finished" });
    expect(result.outcome).toBe("ringing");
    if (result.outcome !== "ringing") return;
    expect(h.labels.get("bot-1")).toBe(`1:${result.requestId}:${h.now() + CALL_REQUEST_RING_MS}`);
    expect(h.notices).toEqual(["Asked to call you: The build finished"]);
    expect(BOT_CALL_REQUEST_LABEL).toBe("amble.botCall.request");
  });

  it("refuses a caller without owner authority and writes nothing", async () => {
    const h = harness({ authorize: async () => false });
    expect(await h.service.requestCall("bot-1", { reason: "hi" })).toEqual({
      outcome: "call_refused",
      code: "CALL_REQUEST_DENIED",
    });
    expect(h.labels.size).toBe(0);
  });

  it("refuses without an owner-visible conversation", async () => {
    const h = harness({ resolveConversation: async () => null });
    expect(await h.service.requestCall("bot-1", { reason: "hi" })).toMatchObject({
      code: "CALL_REQUEST_NO_CONVERSATION",
    });
  });

  it("allows one request per Bot per gap and a daily maximum", async () => {
    const h = harness();
    expect((await h.service.requestCall("bot-1", { reason: "a" })).outcome).toBe("ringing");
    expect(await h.service.requestCall("bot-1", { reason: "b" })).toMatchObject({
      code: "CALL_REQUEST_TOO_SOON",
    });
    expect((await h.service.requestCall("bot-2", { reason: "c" })).outcome).toBe("ringing");
    for (let i = 1; i < CALL_REQUEST_DAILY_MAX; i += 1) {
      h.advance(CALL_REQUEST_MIN_GAP_MS);
      expect((await h.service.requestCall("bot-1", { reason: "again" })).outcome).toBe("ringing");
    }
    h.advance(CALL_REQUEST_MIN_GAP_MS);
    expect(await h.service.requestCall("bot-1", { reason: "again" })).toMatchObject({
      code: "CALL_REQUEST_DAILY_LIMIT",
    });
  });

  it("rejects unknown fields and empty reasons", async () => {
    const h = harness();
    await expect(h.service.requestCall("bot-1", { reason: " " })).rejects.toThrow();
    await expect(
      h.service.requestCall("bot-1", { reason: "hi", phone: "+1555" }),
    ).rejects.toThrow();
  });

  it("does not count a request whose label could not be written", async () => {
    let fail = true;
    const h = harness({
      writeLabel: async () => {
        if (fail) throw new Error("disk");
      },
    });
    expect(await h.service.requestCall("bot-1", { reason: "a" })).toMatchObject({
      code: "CALL_REQUEST_FAILED",
    });
    fail = false;
    expect((await h.service.requestCall("bot-1", { reason: "a" })).outcome).toBe("ringing");
  });

  it("counts two requests made at once as one", async () => {
    const h = harness();
    const results = await Promise.all([
      h.service.requestCall("bot-1", { reason: "a" }),
      h.service.requestCall("bot-1", { reason: "b" }),
    ]);
    expect(results.map((result) => result.outcome).sort()).toEqual(["call_refused", "ringing"]);
  });

  it("also rings a closed phone for an accepted request, and never because of a refusal", async () => {
    const rings: unknown[] = [];
    const h = harness({
      ring: async (request) => {
        rings.push(request);
      },
    });
    const result = await h.service.requestCall("bot-1", { reason: "a" });
    expect(result.outcome).toBe("ringing");
    if (result.outcome !== "ringing") return;
    expect(rings).toEqual([
      {
        requestId: result.requestId,
        expiresAt: h.now() + CALL_REQUEST_RING_MS,
        conversationId: "bot-1",
        agentId: "bot-1",
      },
    ]);
    await h.service.requestCall("bot-1", { reason: "b" });
    expect(rings).toHaveLength(1);
  });

  it("keeps the request when the phone push fails", async () => {
    const h = harness({
      ring: async () => {
        throw new Error("relay down");
      },
    });
    expect((await h.service.requestCall("bot-1", { reason: "a" })).outcome).toBe("ringing");
    expect(h.labels.get("bot-1")).toMatch(/^1:/);
  });
});

describe("call request labels from agents and clients", () => {
  const key = BOT_CALL_REQUEST_LABEL;

  it("is applied to the label update that agent tools and apps share", async () => {
    const written: unknown[] = [];
    const agentManager = {
      updateAgentMetadata: async (_agentId: string, updates: unknown) => {
        written.push(updates);
      },
    } as unknown as Parameters<typeof updateAgentCommand>[0]["agentManager"];
    await updateAgentCommand(
      { agentManager },
      { agentId: "bot-1", labels: { [key]: "1:abcdefgh:1", topic: "x" } },
    );
    expect(
      await updateAgentCommand(
        { agentManager },
        { agentId: "bot-1", labels: { [key]: "1:abcdefgh:1" } },
      ),
    ).toMatchObject({ accepted: false });
    expect(written).toEqual([{ labels: { topic: "x" } }]);
  });

  it("lets a device mark a request handled but not publish a Bot descriptor", async () => {
    const written: unknown[] = [];
    const agentManager = {
      updateAgentMetadata: async (_agentId: string, updates: unknown) => {
        written.push(updates);
      },
    } as unknown as Parameters<typeof updateAgentCommand>[0]["agentManager"];
    await updateAgentCommand(
      { agentManager },
      {
        agentId: "bot-1",
        labels: { [key]: "handled:abcdefgh", "amble.song.agent.v1": '{"version":1}' },
      },
    );
    expect(written).toEqual([{ labels: { [key]: "handled:abcdefgh" } }]);
  });
});
