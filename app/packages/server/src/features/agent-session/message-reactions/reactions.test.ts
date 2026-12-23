import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_REACTIONS_PER_AGENT, MessageReactionsService } from "./service.js";
import { MessageReactionsSession } from "./session.js";
import { createMessageReactionToolBinding } from "./tool.js";
import { withReactionNotes } from "./turn-note.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

const conversation = (): AgentTimelineItem[] => [
  { type: "user_message", messageId: "ask-1", text: "Fix the build" },
  { type: "assistant_message", messageId: "reply-1", text: "The build " },
  { type: "assistant_message", messageId: "reply-1", text: "is\nfixed." },
  { type: "user_message", messageId: "ask-2", text: "Thanks, now ship it" },
  { type: "assistant_message", messageId: "reply-2", text: "Shipped." },
];

async function harness() {
  const directory = await createTempDir("amble-reactions-", { cleanup: "manual" });
  roots.push(directory);
  let items = conversation();
  const warn = vi.fn();
  const create = () =>
    new MessageReactionsService({ directory, readItems: async () => items, warn });
  return {
    directory,
    warn,
    create,
    service: create(),
    setItems(next: AgentTimelineItem[]) {
      items = next;
    },
  };
}

const current = () => true;

describe("MessageReactionsService", () => {
  it("keeps one reaction per reply, replaces it and takes it back", async () => {
    const { service } = await harness();
    await service.setByPerson("a1", "reply-1", "👍");
    await expect(service.setByPerson("a1", "reply-1", "❤️")).resolves.toMatchObject([
      { messageId: "reply-1", emoji: "❤️", by: "person" },
    ]);
    await expect(service.setByPerson("a1", "reply-1", null)).resolves.toEqual([]);
  });

  it("refuses an unknown emoji, a message that is not a reply and an unsafe agent id", async () => {
    const { service } = await harness();
    await expect(service.setByPerson("a1", "reply-1", "🍕")).rejects.toMatchObject({
      code: "MESSAGE_REACTION_INVALID",
    });
    await expect(service.setByPerson("a1", "ask-1", "👍")).rejects.toMatchObject({
      code: "MESSAGE_REACTION_MESSAGE_NOT_FOUND",
    });
    await expect(service.list("../../etc")).rejects.toMatchObject({
      code: "MESSAGE_REACTION_INVALID",
    });
  });

  it("survives a restart and bounds what it keeps", async () => {
    const { service, create, setItems } = await harness();
    const replies = Array.from({ length: MAX_REACTIONS_PER_AGENT + 1 }, (_, index) => ({
      type: "assistant_message" as const,
      messageId: `r${index}`,
      text: "ok",
    }));
    setItems(replies);
    for (const reply of replies) await service.setByPerson("a1", reply.messageId, "👍");
    const kept = await create().list("a1");
    expect(kept).toHaveLength(MAX_REACTIONS_PER_AGENT);
    expect(kept[0]!.messageId).toBe("r1");
  });

  it("moves a damaged file aside and starts again", async () => {
    const { service, directory, warn } = await harness();
    await fs.writeFile(path.join(directory, "a1.json"), "{nope");
    await expect(service.list("a1")).resolves.toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    await expect(fs.readFile(path.join(directory, "a1.json.corrupt"), "utf8")).resolves.toBe(
      "{nope",
    );
  });

  it("tells the agent about each reaction once, with the words it was on", async () => {
    const { service, create } = await harness();
    await expect(service.takeTurnNote("a1", current)).resolves.toBeNull();
    await service.setByPerson("a1", "reply-1", "👍");
    const note = await service.takeTurnNote("a1", current);
    expect(note).toContain('- 👍 on your reply that begins "The build is fixed."');
    await expect(create().takeTurnNote("a1", current)).resolves.toBeNull();
    // Picking the same one again changes nothing; a different one is news.
    await service.setByPerson("a1", "reply-1", "👍");
    await expect(service.takeTurnNote("a1", current)).resolves.toBeNull();
    await service.setByPerson("a1", "reply-1", "👎");
    await expect(service.takeTurnNote("a1", current)).resolves.toContain("👎");
  });

  it("never mentions a reaction taken back, or one on a rewound reply", async () => {
    const { service, setItems } = await harness();
    await service.setByPerson("a1", "reply-1", "👍");
    await service.setByPerson("a1", "reply-1", null);
    await expect(service.takeTurnNote("a1", current)).resolves.toBeNull();
    await service.setByPerson("a1", "reply-2", "😂");
    setItems(conversation().slice(0, 3));
    await expect(service.takeTurnNote("a1", current)).resolves.toBeNull();
    setItems(conversation());
    await expect(service.takeTurnNote("a1", current)).resolves.toBeNull();
  });

  it("keeps a reaction waiting when the turn is no longer current", async () => {
    const { service } = await harness();
    await service.setByPerson("a1", "reply-2", "👍");
    await expect(service.takeTurnNote("a1", () => false)).resolves.toBeNull();
    await expect(service.takeTurnNote("a1", current)).resolves.toContain("Shipped.");
  });

  it("puts the agent's reaction on the latest message a person wrote", async () => {
    const { service, setItems } = await harness();
    setItems([
      ...conversation(),
      {
        type: "user_message",
        messageId: "from-agent",
        text: '<paseo-system version="1" kind="agent" source-agent-id="b" message-id="m">\ndone\n</paseo-system>',
      },
      {
        type: "user_message",
        messageId: "scheduled",
        text: "<paseo-system>\nA schedule fired\n</paseo-system>",
      },
    ]);
    const listener = vi.fn();
    service.subscribe(listener);
    await expect(service.setByAgent("a1", "❤️")).resolves.toMatchObject([
      { messageId: "ask-2", emoji: "❤️", by: "agent" },
    ]);
    expect(listener).toHaveBeenCalledWith("a1", expect.arrayContaining([expect.anything()]));
    // The agent's own reaction is never reported back to it.
    await expect(service.takeTurnNote("a1", current)).resolves.toBeNull();
  });
});

describe("withReactionNotes", () => {
  const admission = {
    assertRunning: vi.fn(async () => undefined),
    prepare: vi.fn(async (...args: unknown[]) => args[2] as never),
  };
  const settled = Promise.resolve();

  it("adds the note to text and block prompts and leaves commands waiting", async () => {
    const take = vi.fn(async () => "NOTE");
    const wrapped = withReactionNotes(admission, { takeTurnNote: take }, vi.fn());
    await expect(wrapped.prepare("a1", "t", "hello", settled, current)).resolves.toBe(
      "hello\n\nNOTE",
    );
    await expect(
      wrapped.prepare("a1", "t", [{ type: "text", text: "hello" }], settled, current),
    ).resolves.toEqual([
      { type: "text", text: "hello" },
      { type: "text", text: "NOTE" },
    ]);
    take.mockClear();
    await expect(wrapped.prepare("a1", "t", "/compact", settled, current)).resolves.toBe(
      "/compact",
    );
    expect(take).not.toHaveBeenCalled();
  });

  it("never fails a turn because the reactions could not be read", async () => {
    const warn = vi.fn();
    const wrapped = withReactionNotes(
      admission,
      {
        takeTurnNote: async () => {
          throw new Error("disk");
        },
      },
      warn,
    );
    await expect(wrapped.prepare("a1", "t", "hello", settled, current)).resolves.toBe("hello");
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("agent.reactions requests", () => {
  async function session(allowed = { read: true, write: true }) {
    const { service } = await harness();
    const sent: Array<{ type: string; payload: Record<string, unknown> }> = [];
    const subject = new MessageReactionsSession({
      service,
      canRead: () => allowed.read,
      canWrite: () => allowed.write,
      agentExists: async (agentId) => agentId !== "missing",
      emitForSource: (message) => sent.push(message as (typeof sent)[number]),
    });
    return { subject, sent, service };
  }
  const get = (agentId: string) =>
    ({ type: "agent.reactions.get.request", requestId: "g", agentId }) as const;
  const set = (agentId: string) =>
    ({
      type: "agent.reactions.set.request",
      requestId: "s",
      agentId,
      messageId: "reply-1",
      emoji: "👍",
    }) as const;

  it("refuses a session without authority and changes nothing", async () => {
    const { subject, sent, service } = await session({ read: true, write: false });
    await subject.dispatch(set("a1"));
    expect(sent[0]!.payload).toMatchObject({ reactions: [], error: "MESSAGE_REACTION_DENIED" });
    await expect(service.list("a1")).resolves.toEqual([]);
  });

  it("answers an unknown chat as unavailable", async () => {
    const { subject, sent } = await session();
    await subject.dispatch(get("missing"));
    expect(sent[0]!.payload).toMatchObject({ error: "MESSAGE_REACTION_UNAVAILABLE" });
  });

  it("sends changes only for chats the session asked about, until it ends", async () => {
    const { subject, sent, service } = await session();
    await subject.dispatch(get("a1"));
    await service.setByPerson("a2", "reply-1", "👍");
    await service.setByPerson("a1", "reply-1", "👍");
    const changes = () => sent.filter((message) => message.type === "agent.reactions.changed");
    expect(changes()).toMatchObject([{ payload: { agentId: "a1" } }]);
    subject.dispose();
    await service.setByPerson("a1", "reply-1", "❤️");
    expect(changes()).toHaveLength(1);
  });
});

describe("react_to_message", () => {
  it("reacts in the caller's own conversation and refuses an empty call", async () => {
    const { service } = await harness();
    const tool = createMessageReactionToolBinding({ service, callerAgentId: "a1" });
    await expect(tool.handler({})).resolves.toMatchObject({ isError: true });
    await expect(tool.handler({ emoji: "😮" })).resolves.toMatchObject({
      structuredContent: { ok: true },
    });
    await expect(service.list("a1")).resolves.toMatchObject([{ messageId: "ask-2", by: "agent" }]);
    await tool.handler({ remove: true });
    await expect(service.list("a1")).resolves.toEqual([]);
  });

  it("says so when there is no message from a person", async () => {
    const { service, setItems } = await harness();
    setItems([]);
    const tool = createMessageReactionToolBinding({ service, callerAgentId: "a1" });
    await expect(tool.handler({ emoji: "👍" })).resolves.toMatchObject({
      isError: true,
      structuredContent: { code: "MESSAGE_REACTION_MESSAGE_NOT_FOUND" },
    });
  });
});
