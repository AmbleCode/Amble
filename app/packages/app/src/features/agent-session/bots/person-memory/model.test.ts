import { describe, expect, test, vi } from "vitest";
import type { BotKnowledgeResult } from "@getpaseo/protocol/bot-knowledge";
import { createPersonFactsModel, matchesMemorySearch, personFactsFailure } from "./model";

type Fact = Extract<BotKnowledgeResult, { type: "person-facts" }>["facts"][number];
const fact = (id: string, text = "Likes metric.", enabled = true, revision = "r1"): Fact => ({
  id,
  text,
  enabled,
  revision,
  source: "owner",
});
const list = (facts: Fact[]): BotKnowledgeResult => ({ type: "person-facts", facts, limit: 40 });

function setup(handler: (request: unknown) => Promise<BotKnowledgeResult>) {
  const request = vi.fn(handler);
  let current = true;
  const model = createPersonFactsModel(
    { request: request as never, isCurrent: () => current },
    () => "new-id",
  );
  return { model, request, drop: () => (current = false) };
}

describe("shared person-level facts model", () => {
  test("loads the list and publishes distinct ready states", async () => {
    const h = setup(async () => list([fact("a")]));
    expect(h.model.getSnapshot().status).toBe("loading");
    await h.model.load();
    expect(h.model.getSnapshot()).toMatchObject({ status: "ready", failure: null, busy: false });
    expect(h.model.getSnapshot().facts).toHaveLength(1);
  });

  test.each([
    ["BOT_KNOWLEDGE_DENIED", "denied"],
    ["BOT_KNOWLEDGE_UNAVAILABLE", "error"],
    ["something else", "error"],
  ] as const)("a refused or unreachable first read is the %s page state", async (code, status) => {
    const h = setup(async () => {
      throw new Error(code);
    });
    await h.model.load();
    expect(h.model.getSnapshot().status).toBe(status);
    expect(h.model.getSnapshot().facts).toEqual([]);
  });

  test("an answer that is not a person-facts list is an error, not a silent empty list", async () => {
    const h = setup(async () => ({ type: "context", text: "x" }));
    await h.model.load();
    expect(h.model.getSnapshot().status).toBe("error");
  });

  test("add sends a new id with no expected revision; edit and pause send the shown revision", async () => {
    const h = setup(async () => list([fact("a")]));
    await h.model.load();
    await h.model.save({ text: "  Sales sheet is Q4.  ", enabled: true });
    expect(h.request).toHaveBeenLastCalledWith({
      action: "person_save",
      factId: "new-id",
      expectedRevision: null,
      text: "Sales sheet is Q4.",
      enabled: true,
    });
    const shown = h.model.getSnapshot().facts[0]!;
    await h.model.save({ text: shown.text, enabled: false, fact: shown });
    expect(h.request).toHaveBeenLastCalledWith({
      action: "person_save",
      factId: "a",
      expectedRevision: "r1",
      text: "Likes metric.",
      enabled: false,
    });
    await h.model.remove(shown);
    expect(h.request).toHaveBeenLastCalledWith({
      action: "person_delete",
      factId: "a",
      expectedRevision: "r1",
    });
  });

  test("an empty fact is never sent", async () => {
    const h = setup(async () => list([]));
    await h.model.load();
    h.request.mockClear();
    expect(await h.model.save({ text: "   ", enabled: true })).toBe(false);
    expect(h.request).not.toHaveBeenCalled();
  });

  test("a refused write keeps the list and names the reason; a conflict re-reads the list", async () => {
    let mode: "ok" | "limit" | "conflict" = "ok";
    let facts = [fact("a")];
    const h = setup(async (request) => {
      const action = (request as { action: string }).action;
      if (action === "person_save" && mode === "limit") throw new Error("BOT_KNOWLEDGE_LIMIT");
      if (action === "person_save" && mode === "conflict") {
        facts = [fact("a", "Changed elsewhere", true, "r2")];
        throw new Error("BOT_KNOWLEDGE_CONFLICT");
      }
      return list(facts);
    });
    await h.model.load();
    mode = "limit";
    expect(await h.model.save({ text: "More", enabled: true })).toBe(false);
    expect(h.model.getSnapshot()).toMatchObject({ status: "ready", failure: "limit" });
    expect(h.model.getSnapshot().facts[0]!.text).toBe("Likes metric.");
    mode = "conflict";
    await h.model.save({ text: "Stale edit", enabled: true, fact: fact("a") });
    expect(h.model.getSnapshot()).toMatchObject({ status: "ready", failure: "conflict" });
    expect(h.model.getSnapshot().facts[0]!.text).toBe("Changed elsewhere");
    h.model.dismissFailure();
    expect(h.model.getSnapshot().failure).toBeNull();
  });

  test("an answer after the connection changed is dropped", async () => {
    let finish!: (value: BotKnowledgeResult) => void;
    const h = setup(() => new Promise((resolve) => (finish = resolve)));
    const pending = h.model.load();
    h.drop();
    finish(list([fact("a")]));
    await pending;
    expect(h.model.getSnapshot().facts).toEqual([]);
  });

  test("one request at a time; a disposed model is re-armed by load", async () => {
    let finish!: (value: BotKnowledgeResult) => void;
    const h = setup(() => new Promise((resolve) => (finish = resolve)));
    const first = h.model.load();
    expect(await h.model.save({ text: "second", enabled: true })).toBe(false);
    expect(h.request).toHaveBeenCalledTimes(1);
    h.model.dispose();
    finish(list([]));
    await first;
    const again = h.model.load();
    finish(list([fact("a")]));
    await again;
    expect(h.model.getSnapshot().status).toBe("ready");
  });

  test("failure codes map to states", () => {
    expect(personFactsFailure(new Error("BOT_KNOWLEDGE_CONFLICT"))).toBe("conflict");
    expect(personFactsFailure(new Error("BOT_KNOWLEDGE_LIMIT"))).toBe("limit");
    expect(personFactsFailure(new Error("BOT_KNOWLEDGE_INVALID"))).toBe("invalid");
    expect(personFactsFailure("nope")).toBe("unavailable");
  });
});

describe("matchesMemorySearch", () => {
  test("needs every word, in any of the texts, whatever the case", () => {
    expect(matchesMemorySearch("", "anything")).toBe(true);
    expect(matchesMemorySearch("  TEA green ", "Likes green tea")).toBe(true);
    expect(matchesMemorySearch("tea research", "Likes tea", "Research Bot")).toBe(true);
    expect(matchesMemorySearch("tea coffee", "Likes tea")).toBe(false);
  });
});
