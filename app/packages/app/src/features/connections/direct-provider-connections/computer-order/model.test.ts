import { describe, expect, it } from "vitest";
import type { PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import {
  chatOwnOrder,
  followsComputerOrder,
  orderForDisplay,
  planOrderMigration,
  rememberComputerOrder,
} from "./model";

function entry(provider: string, id: string, priority: number): PoolEntrySummary {
  return {
    id,
    provider,
    label: id,
    authType: "api_key",
    source: "manual",
    priority,
    status: "ok",
    requestCount: 0,
    borrowed: false,
    connection: { id: `c-${id}`, provider, kind: "key", enabled: true, cliSignIn: false },
  };
}

describe("planOrderMigration", () => {
  const entries = [entry("openai", "a", 0), entry("openai", "b", 1), entry("openai", "c", 2)];

  it("moves listed accounts to the front in the saved order and leaves the rest", () => {
    const plan = planOrderMigration(entries, ["c-c", "elsewhere", "c-b"]);
    expect(plan.migrated).toEqual(["c-c", "c-b"]);
    expect(plan.moves).toEqual([
      { provider: "openai", id: "c", position: 0 },
      { provider: "openai", id: "b", position: 1 },
    ]);
  });

  it("moves nothing when the computer already has that order", () => {
    expect(planOrderMigration(entries, ["c-a", "c-b"])).toEqual({
      moves: [],
      migrated: ["c-a", "c-b"],
    });
  });

  it("ignores providers and ids the device did not save", () => {
    expect(planOrderMigration(entries, ["elsewhere"])).toEqual({ moves: [], migrated: [] });
  });
});

describe("a chat following its computer", () => {
  it("saves no order of its own, but keeps an edited one", () => {
    rememberComputerOrder("host", ["one", "two"]);
    expect(chatOwnOrder(["one", "two"])).toEqual([]);
    expect(chatOwnOrder(["two", "one"])).toEqual(["two", "one"]);
    expect(chatOwnOrder(undefined)).toEqual([]);
  });

  it("still follows after the computer's order changes under an open draft", () => {
    rememberComputerOrder("host", ["one", "two"]);
    rememberComputerOrder("host", ["two", "one"]);
    expect(chatOwnOrder(["one", "two"])).toEqual([]);
  });

  it("shows the computer's order when a chat has none", () => {
    rememberComputerOrder("host", ["two", "one"]);
    expect(orderForDisplay([])).toEqual(["two", "one"]);
    expect(orderForDisplay(["one"])).toEqual(["one"]);
    expect(followsComputerOrder(["one"])).toBe(true);
    expect(followsComputerOrder(["other"])).toBe(false);
  });
});
