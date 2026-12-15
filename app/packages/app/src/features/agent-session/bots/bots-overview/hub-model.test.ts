import { describe, expect, it } from "vitest";
import type { PetState } from "@/features/agent-session/bots/pets";
import type { Dot, DotChat } from "../model";
import { buildHub, classifyHubBot } from "./hub-model";

const dot = (id: string) => ({ id, name: id, instructions: "" }) as Dot;
const chat = (dotId: string, createdAt: number) => ({ dotId, createdAt }) as DotChat;

describe("classifyHubBot", () => {
  it("puts a waiting or failed agent in needs", () => {
    expect(classifyHubBot("waiting", false)).toEqual({ bucket: "needs", reason: "approval" });
    expect(classifyHubBot("failed", true)).toEqual({ bucket: "needs", reason: "failed" });
  });
  it("puts a running agent in working", () => {
    expect(classifyHubBot("run", false)).toEqual({ bucket: "working", reason: "working" });
  });
  it("never treats a draft or a finish beat as work that needs the person", () => {
    expect(classifyHubBot("idle", true)).toEqual({ bucket: "ready", reason: "draft" });
    expect(classifyHubBot("wave", false)).toEqual({ bucket: "ready", reason: "idle" });
    expect(classifyHubBot(undefined, false)).toEqual({ bucket: "ready", reason: "idle" });
  });
});

describe("buildHub", () => {
  const bots = [dot("a"), dot("b"), dot("c"), dot("d"), dot("e")];
  const states = new Map<string, PetState>([
    ["a", "failed"],
    ["b", "run"],
    ["c", "waiting"],
    ["d", "idle"],
  ]);
  const result = buildHub(
    bots,
    states,
    { e: "  hello ", d: "   " },
    new Map([["b", chat("b", 5)]]),
  );

  it("groups bots and orders approvals before failures", () => {
    expect(result.needs.map((item) => item.dot.id)).toEqual(["c", "a"]);
    expect(result.working.map((item) => item.dot.id)).toEqual(["b"]);
    expect(result.ready.map((item) => item.dot.id)).toEqual(["d", "e"]);
  });
  it("keeps the trimmed draft, ignores blank drafts and attaches the latest chat", () => {
    expect(result.ready[1]).toMatchObject({ reason: "draft", draft: "hello" });
    expect(result.ready[0]).toMatchObject({ reason: "idle", draft: null });
    expect(result.working[0].chat?.createdAt).toBe(5);
  });
});

describe("buildHub with the Bots list's status", () => {
  it("follows the list's status over the agent's own report", () => {
    const listed = new Map([
      ["a", { bucket: "needs_input" as const, note: "Ready to review · 1 approval" }],
      ["b", { bucket: null }],
    ]);
    const hub = buildHub(
      [dot("a"), dot("b")],
      new Map<string, PetState>([["b", "run"]]),
      {},
      new Map(),
      (id) => listed.get(id),
    );
    expect(hub.needs).toMatchObject([{ reason: "approval", status: listed.get("a") }]);
    expect(hub.ready).toMatchObject([{ dot: { id: "b" }, reason: "idle" }]);
    expect(hub.working).toEqual([]);
  });
});
