import { describe, expect, it, vi } from "vitest";
import type { ChannelPromptInbox } from "../../features/chat-agents/channel-prompts/index.js";
import { SlackSocketPrompts, type SlackSocketWebSocket } from "./socket-prompts.js";

/** Settled approval cards on Slack: rewritten with chat.update, deleted only if that fails. */
function setup(failMethods: string[] = []) {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const method = String(url).split("/").pop()!;
    calls.push({ method, body: JSON.parse(String(init?.body)) });
    return failMethods.includes(method)
      ? new Response(JSON.stringify({ ok: false, error: "cant_update_message" }))
      : new Response(JSON.stringify({ ok: true, url: "wss://x", ts: "1.2" }));
  });
  const slack = new SlackSocketPrompts({
    botToken: "xoxb-1",
    appToken: "xapp-1",
    ownerUserId: "UOWNER",
    allowedChannelIds: ["C1"],
    prompts: {} as unknown as ChannelPromptInbox,
    fetch: fetchMock as unknown as typeof fetch,
    connect: () =>
      ({ on: () => undefined, send: () => undefined, close: vi.fn() }) as SlackSocketWebSocket,
  });
  return { slack, calls };
}
const card = {
  token: "tok",
  title: "Run command",
  detail: "ls",
  scopes: ["once", "session"] as const,
  denyOnly: false,
};

describe("Slack settled approval cards", () => {
  it.each([
    ["approved", "Approved."],
    ["approved_session", "Approved for this session."],
    ["denied", "Denied."],
    ["expired", "Approval request expired. Nothing was approved."],
  ])("rewrites the card for %s with chat.update and removes the buttons", async (status, line) => {
    const { slack, calls } = setup();
    const surface = slack.createSurface({ channelId: "C1", threadTs: "9.9" });
    await surface.sendApprovalPrompt!(card);
    await surface.withdraw!("tok", "answered", { kind: "approval", status });
    expect(calls.map((c) => c.method)).toEqual(["chat.postMessage", "chat.update"]);
    const update = calls[1]!.body;
    expect(update).toMatchObject({ channel: "C1", ts: "1.2", text: line });
    expect(JSON.stringify(update.blocks)).not.toContain('"actions"');
    expect(JSON.stringify(update.blocks)).toContain(line);
  });
  it("deletes the card only when it cannot be updated", async () => {
    const { slack, calls } = setup(["chat.update"]);
    const surface = slack.createSurface({ channelId: "C1" });
    await surface.sendApprovalPrompt!(card);
    await surface.withdraw!("tok", "answered", { kind: "approval", status: "approved" });
    expect(calls.map((c) => c.method)).toEqual(["chat.postMessage", "chat.update", "chat.delete"]);
  });
  it("deletes a card that ended without an outcome", async () => {
    const { slack, calls } = setup();
    const surface = slack.createSurface({ channelId: "C1" });
    await surface.sendApprovalPrompt!(card);
    await surface.withdraw!("tok", "ended");
    expect(calls.map((c) => c.method)).toEqual(["chat.postMessage", "chat.delete"]);
  });
  it("does nothing for a card that was never posted", async () => {
    const { slack, calls } = setup();
    const surface = slack.createSurface({ channelId: "C1" });
    await surface.withdraw!("never", "answered", { kind: "approval", status: "approved" });
    expect(calls).toEqual([]);
  });
});
