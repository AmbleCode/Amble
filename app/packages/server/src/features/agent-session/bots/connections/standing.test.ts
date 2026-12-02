import { describe, expect, it } from "vitest";
import { botsSchemaHash, BotsStandingAnswers, type BotsStandingKey } from "./standing.js";

const key = (over: Partial<BotsStandingKey> = {}): BotsStandingKey => ({
  agentId: "agent-1",
  dotId: "bot-1",
  serverName: "mail",
  toolName: "send",
  configRevision: "rev",
  schemaHash: botsSchemaHash("{}"),
  ...over,
});
function store(initial: unknown = null) {
  let saved: unknown = initial;
  let clock = 1000;
  const persistence = {
    load: async () => structuredClone(saved),
    save: async (value: unknown) => {
      saved = structuredClone(value);
    },
  };
  return {
    answers: new BotsStandingAnswers(persistence, () => (clock += 10)),
    saved: () => saved,
  };
}
const owner = { dotId: "bot-1", agentId: "agent-1" };

describe("standing answers list and Turn off", () => {
  it("lists only this Bot's answers, and conversation answers only for this conversation", async () => {
    const { answers } = store();
    await answers.grant("always", key(), "send", "run-1");
    await answers.grant("always", key({ dotId: "bot-2", toolName: "post" }), "post");
    await answers.grant("conversation", key({ toolName: "delete_all" }), "delete");
    await answers.grant("conversation", key({ agentId: "agent-2", toolName: "other" }), "send");
    const list = await answers.list(owner);
    expect(list.map((entry) => `${entry.scope}:${entry.toolName}`)).toEqual([
      "conversation:delete_all",
      "always:send",
    ]);
    expect(list.find((entry) => entry.toolName === "send")).toMatchObject({ runId: "run-1" });
  });

  it("revoke removes one answer and refuses an id from another Bot or conversation", async () => {
    const { answers, saved } = store();
    await answers.grant("always", key(), "send");
    await answers.grant("conversation", key({ toolName: "post" }), "post");
    const [first, second] = await answers.list(owner);
    const stranger = { dotId: "bot-2", agentId: "agent-2" };
    expect(await answers.revoke(first!.id, stranger)).toBeNull();
    expect(await answers.revoke(second!.id, stranger)).toBeNull();
    expect(await answers.list(owner)).toHaveLength(2);
    expect(await answers.revoke(first!.id, owner)).toMatchObject({ toolName: first!.toolName });
    expect(await answers.revoke(first!.id, owner)).toBeNull();
    await answers.revoke(second!.id, owner);
    expect(await answers.list(owner)).toEqual([]);
    expect(saved()).toEqual({ version: 1, always: [] });
    expect(await answers.matches(key())).toBeNull();
  });

  it("used records the time and run of the last use for both scopes", async () => {
    const { answers } = store();
    await answers.grant("always", key(), "send", "run-1");
    await answers.grant("conversation", key({ toolName: "post" }), "post", "run-2");
    await answers.used(key(), "always", "run-3");
    await answers.used(key({ toolName: "post" }), "conversation", "run-4");
    const list = await answers.list(owner);
    expect(list.map((entry) => entry.runId).sort()).toEqual(["run-3", "run-4"]);
    expect(list.every((entry) => entry.lastUsedAt! > entry.createdAt)).toBe(true);
  });

  it("an entry saved before this slice (no last used) still loads and lists", async () => {
    const { answers } = store({
      version: 1,
      always: [
        {
          id: "old",
          dotId: "bot-1",
          serverName: "mail",
          toolName: "send",
          configRevision: "rev",
          schemaHash: botsSchemaHash("{}"),
          kind: "send",
          createdAt: 5,
        },
      ],
    });
    expect(await answers.list(owner)).toEqual([
      expect.objectContaining({ id: "old", scope: "always", createdAt: 5 }),
    ]);
    expect(await answers.matches(key())).toBe("always");
  });

  it("an unreadable list throws instead of listing nothing", async () => {
    const { answers } = store({ version: 1, always: "corrupt" });
    await expect(answers.list(owner)).rejects.toThrow("SONG_CONNECTIONS_UNAVAILABLE");
    await expect(answers.revoke("x", owner)).rejects.toThrow("SONG_CONNECTIONS_UNAVAILABLE");
  });
});
