import { describe, expect, it } from "vitest";
import { BotsComputerStandingAnswers, type BotsComputerStandingKey } from "./standing.js";

const key = (over: Partial<BotsComputerStandingKey> = {}): BotsComputerStandingKey => ({
  agentId: "agent-1",
  host: "example.com",
  verb: "click",
  kind: "send",
  policyRevision: 3,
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
    answers: new BotsComputerStandingAnswers(persistence, () => (clock += 10)),
    saved: () => saved,
  };
}

describe("BotsComputerStandingAnswers", () => {
  it("matches only the exact host, verb, kind and policy revision", async () => {
    const { answers } = store();
    await answers.grant("conversation", key());
    expect(await answers.matches(key())).toBe("conversation");
    expect(await answers.matches(key({ host: "other.com" }))).toBeNull();
    expect(await answers.matches(key({ verb: "type" }))).toBeNull();
    expect(await answers.matches(key({ kind: "post" }))).toBeNull();
    // A policy change makes the answer stale: the next action asks again.
    expect(await answers.matches(key({ policyRevision: 4 }))).toBeNull();
  });

  it("keeps an always answer across a restart and ends a conversation answer with it", async () => {
    let saved: unknown = null;
    const persistence = {
      load: async () => structuredClone(saved),
      save: async (value: unknown) => {
        saved = structuredClone(value);
      },
    };
    const answers = new BotsComputerStandingAnswers(persistence, () => 1000);
    await answers.grant("always", key({ kind: "delete" }));
    await answers.grant("conversation", key({ verb: "type", kind: "post" }));
    expect(await answers.matches(key({ kind: "delete" }))).toBe("always");
    const second = new BotsComputerStandingAnswers(persistence, () => 2000);
    expect(await second.matches(key({ kind: "delete" }))).toBe("always");
    expect(await second.matches(key({ verb: "type", kind: "post" }))).toBeNull();
  });

  it("refuses a standing answer for a kind that may not have one", async () => {
    const { answers } = store();
    for (const kind of ["pay", "share", "credential_change", "other"] as const) {
      await expect(answers.grant("always", key({ kind }))).rejects.toThrow(
        "SONG_COMPUTER_POLICY_UNAVAILABLE",
      );
    }
  });

  it("lists this Bot's answers and Turn off removes one, refusing another Bot's id", async () => {
    const { answers } = store();
    await answers.grant("always", key({ kind: "delete" }));
    await answers.grant("conversation", key({ verb: "type" }));
    const second = new BotsComputerStandingAnswers(
      {
        load: async () => null,
        save: async () => {},
      },
      () => 2000,
    );
    await second.grant("always", key({ agentId: "agent-2" }));
    const list = await answers.list("agent-1");
    expect(list.map((entry) => `${entry.verb}:${entry.host}`)).toEqual([
      "click:example.com",
      "type:example.com",
    ]);
    expect(await answers.revoke(list[0]!.id, "agent-2")).toBeNull();
    expect(await answers.revoke(list[0]!.id, "agent-1")).toMatchObject({ verb: "click" });
    expect(await answers.list("agent-1")).toHaveLength(1);
  });

  it("caps the saved list", async () => {
    const { answers } = store();
    for (let index = 0; index < 64; index += 1)
      await answers.grant("always", key({ host: `host-${index}.example` }));
    await expect(answers.grant("always", key({ host: "one-too-many.example" }))).rejects.toThrow(
      "SONG_COMPUTER_LIMIT",
    );
  });

  it("an unreadable file is unavailable, never an empty list", async () => {
    const { answers } = store({ version: 1, always: "corrupt" });
    await expect(answers.list("agent-1")).rejects.toThrow("SONG_COMPUTER_POLICY_UNAVAILABLE");
    await expect(answers.matches(key())).resolves.toBeNull();
  });

  it("clearStale drops answers bound to another revision", async () => {
    const { answers } = store();
    await answers.grant("always", key({ policyRevision: 1 }));
    await answers.clearStale("agent-1", 2);
    expect(await answers.matches(key({ policyRevision: 1 }))).toBeNull();
    expect(await answers.list("agent-1")).toEqual([]);
  });
});
