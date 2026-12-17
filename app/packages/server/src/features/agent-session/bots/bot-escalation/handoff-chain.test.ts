import { describe, expect, it } from "vitest";
import {
  BOT_HANDOFF_CHAIN_TTL_MS,
  BotHandoffChain,
  DEFAULT_BOT_HANDOFF_MAX_CHAIN,
  parseBotHandoffMaxChain,
} from "./index.js";

function chain(maxHops = 3) {
  let t = 1_000_000;
  const c = new BotHandoffChain({ maxHops, now: () => t });
  return { c, advance: (ms: number) => void (t += ms) };
}

describe("BotHandoffChain", () => {
  it("allows hops up to the cap across calls, then refuses", () => {
    const { c } = chain(3);
    expect(c.admit("root", "b", "one").type).toBe("allow");
    expect(c.admit("root", "b", "two").type).toBe("allow");
    expect(c.admit("root", "c", "three").type).toBe("allow");
    expect(c.admit("root", "b", "four")).toEqual({
      type: "refuse",
      code: "BOT_HANDOFF_CHAIN_EXCEEDED",
    });
  });

  it("keeps separate chains for separate roots", () => {
    const { c } = chain(1);
    expect(c.admit("root-1", "b", "x").type).toBe("allow");
    expect(c.admit("root-2", "b", "x").type).toBe("allow");
    expect(c.admit("root-1", "b", "y").type).toBe("refuse");
  });

  it("refuses the same request to the same bot, ignoring whitespace", () => {
    const { c } = chain(5);
    expect(c.admit("root", "b", "Summarize  the\nreport").type).toBe("allow");
    expect(c.admit("root", "b", "  Summarize the report ")).toEqual({
      type: "refuse",
      code: "BOT_HANDOFF_DUPLICATE",
    });
  });

  it("an Owner recovery retry may repeat the same ask but still counts against the cap", () => {
    const { c } = chain(2);
    expect(c.admit("root", "b", "Summarize").type).toBe("allow");
    expect(c.admit("root", "b", "Summarize")).toEqual({
      type: "refuse",
      code: "BOT_HANDOFF_DUPLICATE",
    });
    expect(c.admit("root", "b", "Summarize", { allowDuplicate: true }).type).toBe("allow");
    expect(c.admit("root", "b", "Summarize", { allowDuplicate: true })).toEqual({
      type: "refuse",
      code: "BOT_HANDOFF_CHAIN_EXCEEDED",
    });
  });

  it("allows the same text to a different bot, and different text to the same bot", () => {
    const { c } = chain(5);
    expect(c.admit("root", "b", "Summarize").type).toBe("allow");
    expect(c.admit("root", "c", "Summarize").type).toBe("allow");
    expect(c.admit("root", "b", "Summarize, shorter").type).toBe("allow");
  });

  it("does not treat different case as the same request", () => {
    const { c } = chain(5);
    expect(c.admit("root", "b", "Fix it").type).toBe("allow");
    expect(c.admit("root", "b", "fix it").type).toBe("allow");
  });

  it("a released reservation is neither a duplicate nor another hop", () => {
    const { c } = chain(1);
    const first = c.admit("root", "b", "task");
    if (first.type !== "allow") throw new Error("expected allow");
    expect(c.admit("root", "b", "task").type).toBe("refuse");
    first.release();
    expect(c.admit("root", "b", "task").type).toBe("allow");
  });

  it("release is idempotent", () => {
    const { c } = chain(2);
    const a = c.admit("root", "b", "one");
    const b = c.admit("root", "c", "two");
    if (a.type !== "allow" || b.type !== "allow") throw new Error("expected allow");
    a.release();
    a.release();
    a.release();
    // One reservation (b) still stands, so exactly one hop is left.
    expect(c.admit("root", "d", "three").type).toBe("allow");
    expect(c.admit("root", "e", "four").type).toBe("refuse");
  });

  it("an idle chain expires and starts fresh", () => {
    const { c, advance } = chain(1);
    expect(c.admit("root", "b", "task").type).toBe("allow");
    expect(c.admit("root", "b", "other").type).toBe("refuse");
    advance(BOT_HANDOFF_CHAIN_TTL_MS + 1);
    expect(c.admit("root", "b", "task").type).toBe("allow");
  });

  it("a handoff extends the chain's life", () => {
    const { c, advance } = chain(3);
    c.admit("root", "b", "one");
    advance(BOT_HANDOFF_CHAIN_TTL_MS - 1000);
    c.admit("root", "b", "two");
    advance(BOT_HANDOFF_CHAIN_TTL_MS - 1000);
    c.admit("root", "b", "three");
    expect(c.admit("root", "b", "four").type).toBe("refuse");
  });

  it("releasing after the chain expired does not undo the new chain", () => {
    const { c, advance } = chain(2);
    const old = c.admit("root", "b", "task");
    if (old.type !== "allow") throw new Error("expected allow");
    advance(BOT_HANDOFF_CHAIN_TTL_MS + 1);
    expect(c.admit("root", "b", "task").type).toBe("allow");
    old.release();
    expect(c.admit("root", "b", "task")).toMatchObject({ code: "BOT_HANDOFF_DUPLICATE" });
  });

  it("reset ends a chain at once", () => {
    const { c } = chain(1);
    c.admit("root", "b", "task");
    c.reset("root");
    expect(c.admit("root", "b", "task").type).toBe("allow");
  });

  it("bounds the number of remembered chains", () => {
    const { c } = chain(1);
    for (let i = 0; i < 700; i += 1) c.admit(`root-${i}`, "b", "task");
    // The oldest were evicted, so root-0 starts over rather than being refused.
    expect(c.admit("root-0", "b", "task").type).toBe("allow");
  });
});

describe("parseBotHandoffMaxChain", () => {
  it("accepts a positive integer and falls back on anything else", () => {
    expect(parseBotHandoffMaxChain("4", 6)).toBe(4);
    expect(parseBotHandoffMaxChain("1", 6)).toBe(1);
    expect(parseBotHandoffMaxChain("0", 6)).toBe(6);
    expect(parseBotHandoffMaxChain("-2", 6)).toBe(6);
    expect(parseBotHandoffMaxChain("2.5", 6)).toBe(6);
    expect(parseBotHandoffMaxChain("many", 6)).toBe(6);
    expect(parseBotHandoffMaxChain("", 6)).toBe(6);
    expect(parseBotHandoffMaxChain(undefined, DEFAULT_BOT_HANDOFF_MAX_CHAIN)).toBe(
      DEFAULT_BOT_HANDOFF_MAX_CHAIN,
    );
  });
});
