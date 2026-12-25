import { describe, expect, test } from "vitest";
import { WATCH_GRANT_TTL_MS } from "@getpaseo/protocol/watch-calls";
import { grantResult, WatchGrantRegistry } from "./grants.js";

const SCOPE = "11111111-1111-4111-8111-111111111111";

function registry() {
  let now = 1_000;
  let next = 0;
  const grants = new WatchGrantRegistry({
    now: () => now,
    uuid: () => `00000000-0000-4000-8000-${String(++next).padStart(12, "0")}`,
  });
  return { grants, advance: (ms: number) => (now += ms) };
}

describe("watch call grants", () => {
  test("a grant names its tools and ends after half an hour (hermes-conduit: grant lifetime)", () => {
    const { grants, advance } = registry();
    const issued = grants.issue("watch-1", { op: "grant", tools: ["jobs"] });
    expect(issued.ok).toBe(true);
    if (!issued.ok) return;
    expect(grantResult(issued.grant).expiresAt).toBe(1_000 + WATCH_GRANT_TTL_MS);
    expect(grants.live("watch-1", issued.grant.id)).toBeDefined();
    advance(WATCH_GRANT_TTL_MS);
    expect(grants.live("watch-1", issued.grant.id)).toBeUndefined();
  });

  test("another device never sees or ends a grant", () => {
    const { grants } = registry();
    const issued = grants.issue("watch-1", { op: "grant", tools: ["jobs"] });
    if (!issued.ok) throw new Error("expected a grant");
    expect(grants.live("watch-2", issued.grant.id)).toBeUndefined();
    expect(grants.revoke("watch-2", issued.grant.id)).toBe(false);
    expect(grants.live("watch-1", issued.grant.id)).toBeDefined();
  });

  test("revoke ends a grant once", () => {
    const { grants } = registry();
    const issued = grants.issue("watch-1", { op: "grant", tools: ["jobs"] });
    if (!issued.ok) throw new Error("expected a grant");
    expect(grants.revoke("watch-1", issued.grant.id)).toBe(true);
    expect(grants.revoke("watch-1", issued.grant.id)).toBe(false);
  });

  test("a tool without what it needs is a malformed grant", () => {
    const { grants } = registry();
    expect(grants.issue("w", { op: "grant", tools: ["memory"] })).toEqual({
      ok: false,
      error: "WATCH_GRANT_INVALID",
    });
    expect(grants.issue("w", { op: "grant", tools: ["answer"] })).toEqual({
      ok: false,
      error: "WATCH_GRANT_INVALID",
    });
    expect(grants.issue("w", { op: "grant", tools: ["jobs"], memoryScope: SCOPE }).ok).toBe(false);
    expect(grants.issue("w", { op: "grant", tools: ["jobs"], answerApprovals: true }).ok).toBe(
      false,
    );
  });

  test("a renewal can lose scope, never gain it (hermes-conduit: scope can only narrow)", () => {
    const { grants } = registry();
    const first = grants.issue("w", {
      op: "grant",
      tools: ["jobs", "memory", "answer"],
      memoryScope: SCOPE,
      memoryRecall: true,
      answerSessions: ["a", "b"],
      answerApprovals: true,
    });
    if (!first.ok) throw new Error("expected a grant");
    const narrower = grants.issue("w", {
      op: "grant",
      tools: ["jobs", "answer"],
      answerSessions: ["a"],
      renews: first.grant.id,
    });
    expect(narrower.ok).toBe(true);
    if (!narrower.ok) return;
    // The renewed grant replaced the first.
    expect(grants.live("w", first.grant.id)).toBeUndefined();
    expect(narrower.grant.answerApprovals).toBe(false);
    // The narrower grant cannot reopen what it dropped.
    for (const wider of [
      { tools: ["jobs", "memory"] as const, memoryScope: SCOPE },
      { tools: ["jobs", "answer"] as const, answerSessions: ["a", "b"] },
      { tools: ["jobs", "answer"] as const, answerSessions: ["a"], answerApprovals: true },
    ]) {
      expect(grants.issue("w", { op: "grant", ...wider, renews: narrower.grant.id })).toEqual({
        ok: false,
        error: "WATCH_GRANT_RENEWAL_DENIED",
      });
    }
  });

  test("memory keeps one scope across a renewal; a different scope is a different call", () => {
    const { grants } = registry();
    const first = grants.issue("w", { op: "grant", tools: ["memory"], memoryScope: SCOPE });
    if (!first.ok) throw new Error("expected a grant");
    const other = "22222222-2222-4222-8222-222222222222";
    expect(
      grants.issue("w", {
        op: "grant",
        tools: ["memory"],
        memoryScope: other,
        renews: first.grant.id,
      }),
    ).toEqual({ ok: false, error: "WATCH_GRANT_RENEWAL_DENIED" });
    expect(
      grants.issue("w", {
        op: "grant",
        tools: ["memory"],
        memoryScope: SCOPE,
        renews: first.grant.id,
      }).ok,
    ).toBe(true);
  });

  test("an expired, revoked or unknown grant cannot be renewed", () => {
    const { grants, advance } = registry();
    const first = grants.issue("w", { op: "grant", tools: ["jobs"] });
    if (!first.ok) throw new Error("expected a grant");
    advance(WATCH_GRANT_TTL_MS + 1);
    expect(grants.issue("w", { op: "grant", tools: ["jobs"], renews: first.grant.id }).ok).toBe(
      false,
    );
    expect(
      grants.issue("w", {
        op: "grant",
        tools: ["jobs"],
        renews: "99999999-9999-4999-8999-999999999999",
      }).ok,
    ).toBe(false);
  });

  test("revoking a device ends everything it held and nothing else", () => {
    const { grants } = registry();
    const mine = grants.issue("w1", { op: "grant", tools: ["jobs"] });
    const theirs = grants.issue("w2", { op: "grant", tools: ["jobs"] });
    if (!mine.ok || !theirs.ok) throw new Error("expected grants");
    expect(grants.revokeAll("w1")).toBe(1);
    expect(grants.live("w1", mine.grant.id)).toBeUndefined();
    expect(grants.live("w2", theirs.grant.id)).toBeDefined();
  });

  test("a device that never revokes cannot grow the computer without bound", () => {
    const { grants } = registry();
    const first = grants.issue("w", { op: "grant", tools: ["jobs"] });
    if (!first.ok) throw new Error("expected a grant");
    for (let index = 0; index < 20; index += 1) grants.issue("w", { op: "grant", tools: ["jobs"] });
    expect(grants.live("w", first.grant.id)).toBeUndefined();
  });
});
