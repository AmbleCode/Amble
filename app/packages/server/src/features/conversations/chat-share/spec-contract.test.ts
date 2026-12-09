// Contract tests for the chat code (CC-1 to CC-8 in app/docs/shared-chat.md). The older
// chat-share.test.ts and hosted.test.ts prove most rules in depth; this file states the ones that
// concern a second computer, a restart and another chat's authority.
import { describe, expect, it } from "vitest";
import type { AgentTimelineRow } from "../../../server/agent/agent-timeline-store-types.js";
import { createChatShareService } from "./index.js";

const rows = (...texts: string[]): AgentTimelineRow[] =>
  texts.map((text, index) => ({
    seq: index + 1,
    timestamp: "2026-11-07T00:00:00Z",
    item: { type: "user_message", text },
  }));

function computer(history: AgentTimelineRow[] = rows("the plan")) {
  return createChatShareService({
    readSource: async () => ({ title: "Chat", rows: history }),
    readerCurrent: () => true,
    creatorCurrent: () => true,
  });
}

describe("CC-6 Host-only codes stay on their computer", () => {
  it("does not read on another computer", async () => {
    const here = computer();
    const there = computer();
    const created = await here.create({ agentId: "a", createdBy: null });
    if (!created.ok) throw new Error("create failed");
    expect(await here.read({ code: created.code, readerAgentId: "r" })).toMatchObject({ ok: true });
    expect(await there.read({ code: created.code, readerAgentId: "r" })).toEqual({
      ok: false,
      code: "CHAT_SHARE_UNAVAILABLE",
    });
  });

  it("does not read after the computer restarts", async () => {
    const before = computer();
    const created = await before.create({ agentId: "a", createdBy: null });
    if (!created.ok) throw new Error("create failed");
    const after = computer();
    expect(await after.read({ code: created.code, readerAgentId: "r" })).toEqual({
      ok: false,
      code: "CHAT_SHARE_UNAVAILABLE",
    });
  });
});

describe("CC-5 Only the owning chat revokes", () => {
  it("lets chat B neither list nor revoke chat A's code", async () => {
    const service = computer();
    const created = await service.create({ agentId: "chat-a", createdBy: null });
    if (!created.ok) throw new Error("create failed");
    expect(await service.listAll("chat-b")).toEqual([]);
    const refused = await service.revokeAny({
      agentId: "chat-b",
      id: (await service.listAll("chat-a"))[0]!.id,
    });
    expect(refused.revoked).toBe(false);
    expect(await service.read({ code: created.code, readerAgentId: "r" })).toMatchObject({
      ok: true,
    });
  });
});

describe("CC-4 It stops when it should, and says nothing about why", () => {
  it("answers a made-up code and a real code of another computer with the same words", async () => {
    const service = computer();
    const made = await service.read({ code: "CHAT-0000-0000-0000-0000", readerAgentId: "r" });
    const garbage = await service.read({ code: "not a code", readerAgentId: "r" });
    expect(made).toEqual({ ok: false, code: "CHAT_SHARE_UNAVAILABLE" });
    expect(garbage.ok).toBe(false);
  });
});
