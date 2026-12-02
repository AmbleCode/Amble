/**
 * Condition tests. The spacing tables
 * (portions Copyright (c) 2026 OpenFuse contributors, MIT) are driven through
 * `decideCheck` directly. The recurring cases are the scenarios of
 * `tests/monitor-recovery.test.ts` "alerts on recurring changes".
 */
import { describe, expect, test } from "vitest";
import type { SongTrackingCondition } from "@getpaseo/protocol/song-tracking";
import {
  boundedExcerpt,
  decideCheck,
  looksLikeLoginWall,
  maskPageText,
  type TrackingMemory,
} from "./condition.js";

const empty: TrackingMemory = { lastHash: null, matched: false, page: null };

describe("contains spacing (monitor-contains-spacing)", () => {
  test.each([
    ["In stock", "Status: In stock", true],
    ["In stock ", "Status: In stock", true],
    [" in stock", "Status: In stock", true],
    ["In  stock", "Status: In stock.", true],
    ["In\nstock", "Status: In\n  stock", true],
    ["In stock", "Status: In stock now", true],
    ["Sold out ", "Status: In stock", false],
  ] as const)("watching %j in %j matches %s", (text, page, expected) => {
    const decision = decideCheck({ kind: "contains", text }, empty, page);
    expect(decision.memory.matched).toBe(expected);
    expect(decision.shouldNotify).toBe(expected);
  });
});

describe("price spacing (monitor-price-spacing)", () => {
  test.each([
    ["Price: $9.99", true],
    ["Price: $ 9.99", true],
    ["Price: $\t9.99", true],
    ["Price: $ 9.99", true],
    ["Price: $\n9.99", true],
    ["Price: USD 9.99", true],
    ["Price: $ 12.00", false],
    ["Price: $ 10.00", false],
  ] as const)("a price below 10 in %j is %s", (page, expected) => {
    const decision = decideCheck({ kind: "price", below: 10 }, empty, page);
    expect(decision.memory.matched).toBe(expected);
    expect(decision.shouldNotify).toBe(expected);
  });

  test("thousands separators are read", () => {
    expect(decideCheck({ kind: "price", below: 1500 }, empty, "Now $1,299.00").shouldNotify).toBe(
      true,
    );
    expect(decideCheck({ kind: "price", below: 1000 }, empty, "Now $1,299.00").shouldNotify).toBe(
      false,
    );
  });
});

/** Runs the pages in order, committing each decision's memory, and counts the alerts. */
function alerts(condition: SongTrackingCondition, pages: string[]) {
  let memory = empty;
  let count = 0;
  const outcomes: string[] = [];
  for (const page of pages) {
    const decision = decideCheck(condition, memory, page);
    memory = decision.memory;
    if (decision.shouldNotify) count += 1;
    outcomes.push(decision.outcome);
  }
  return { count, outcomes, memory };
}

describe("recurring changes alert once per event (monitor-recovery)", () => {
  test("change: the first page is a baseline, then each change alerts", () => {
    const run = alerts({ kind: "change" }, [
      "Sold out",
      "Available now",
      "Sold out",
      "Available now",
    ]);
    expect(run.count).toBe(3);
    expect(run.outcomes).toEqual(["baseline", "matched", "matched", "matched"]);
  });
  test("contains: alerts on the rising edge only", () => {
    const run = alerts({ kind: "contains", text: "available now" }, [
      "Sold out",
      "Available now",
      "Sold out",
      "Available now",
    ]);
    expect(run.count).toBe(2);
  });
  test("price: alerts on the rising edge only", () => {
    const run = alerts({ kind: "price", below: 50 }, [
      "Price: $80",
      "Price: $40",
      "Price: $80",
      "Price: $40",
    ]);
    expect(run.count).toBe(2);
  });
  test("unchanged pages stay quiet after any condition", () => {
    const conditions: SongTrackingCondition[] = [
      { kind: "change" },
      { kind: "contains", text: "available now" },
      { kind: "price", below: 50 },
    ];
    for (const condition of conditions) {
      const run = alerts(condition, [
        "Available now $40",
        "Available now $40",
        "Available now $40",
      ]);
      expect(run.count).toBe(condition.kind === "change" ? 0 : 1);
    }
  });
  test("a condition that stays true is still_matched, not a new alert", () => {
    const run = alerts({ kind: "contains", text: "in stock" }, ["In stock", "In stock"]);
    expect(run.outcomes).toEqual(["matched", "still_matched"]);
  });
  test("a relative time alone is quiet", () => {
    const run = alerts({ kind: "change" }, ["Post 5 minutes ago", "Post 6 minutes ago"]);
    expect(run.outcomes).toEqual(["baseline", "quiet"]);
    expect(run.count).toBe(0);
  });
  test("a change says what changed", () => {
    const run = decideCheck(
      { kind: "change" },
      decideCheck({ kind: "change" }, empty, "Shop\nPrice: $399.99\nBlue").memory,
      "Shop\nPrice: $279.99\nRed",
    );
    expect(run.shouldNotify).toBe(true);
    expect(run.summary).toContain("279.99");
    expect(run.summary.length).toBeLessThanOrEqual(600);
  });
});

describe("page text bounds and masking", () => {
  test("credential-shaped text is masked before it is compared or kept", () => {
    const text = [
      "Account",
      "Bearer abcdefghijklmnop1234",
      "password: hunter2hunter2",
      "sk-abcdefghijklmnopqrstuv",
      "Cookie: sessionid=abcdef0123456789",
      "a".repeat(60),
    ].join("\n");
    const masked = maskPageText(text);
    for (const secret of [
      "abcdefghijklmnop1234",
      "hunter2hunter2",
      "sk-abcdefghij",
      "abcdef0123456789",
      "a".repeat(60),
    ])
      expect(masked).not.toContain(secret);
    const decision = decideCheck({ kind: "change" }, empty, text);
    expect(JSON.stringify(decision.memory)).not.toContain("hunter2");
    expect(JSON.stringify(decision.memory)).not.toContain("abcdefghijklmnop1234");
  });
  test("a changed secret alone is not a visible change (it is masked)", () => {
    const first = decideCheck({ kind: "change" }, empty, "Page\ntoken: aaaaaaaaaaaa");
    const second = decideCheck({ kind: "change" }, first.memory, "Page\ntoken: bbbbbbbbbbbb");
    expect(second.outcome).toBe("unchanged");
  });
  test("the summary is bounded and never the whole page", () => {
    const page = Array.from({ length: 400 }, (_, i) => `line ${i} ${"x".repeat(80)}`).join("\n");
    const decision = decideCheck({ kind: "contains", text: "line 7 " }, empty, page);
    expect(decision.summary.length).toBeLessThanOrEqual(240);
    expect(boundedExcerpt(page).length).toBeLessThanOrEqual(600);
  });
  test("kept lines are bounded", () => {
    const page = Array.from({ length: 1000 }, (_, i) => `line ${i}`).join("\n");
    const decision = decideCheck({ kind: "change" }, empty, page);
    expect(decision.memory.page!.lines.length).toBeLessThanOrEqual(200);
  });
  test("a page past the reader bound is cut and reported", () => {
    expect(decideCheck({ kind: "change" }, empty, "a ".repeat(20_000)).truncated).toBe(true);
  });
});

describe("login walls", () => {
  const home = "https://a.example.com/";
  test("a move to a login address is a wall", () => {
    expect(
      looksLikeLoginWall(
        "Welcome",
        "https://a.example.com/orders",
        "https://a.example.com/login?next=/orders",
      ),
    ).toBe(true);
    expect(
      looksLikeLoginWall("Welcome", "https://a.example.com/login", "https://a.example.com/login"),
    ).toBe(false);
  });
  test("a short page asking for a password and a sign-in is a wall; long prose is not", () => {
    expect(looksLikeLoginWall("Sign in\nEmail\nPassword\nForgot password?", home, home)).toBe(true);
    expect(
      looksLikeLoginWall("Order 1234 shipped. ".repeat(300) + "password sign in", home, home),
    ).toBe(false);
  });
});
