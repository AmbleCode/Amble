// Cases ported from Hermes Agent tests/approval/test_tool_policy.py (MIT, Copyright (c) 2025 Nous
// Research) at commit 5a39e847e and its recipient fixes, plus Amble-written cases. The describe
// label names the source for the port.
import { describe, expect, it } from "vitest";

import {
  evaluateToolRules,
  globMatches,
  parseToolRule,
  ToolRulesUnavailable,
  type ToolRule,
} from "./rules.js";

const TOOL = "zz_policy_probe";
const rules = (block: Record<string, string>): ToolRule[] =>
  Object.entries(block).map(([key, verb]) => parseToolRule(key, verb));
const verdict = (block: Record<string, string>, tool: string, args: unknown) =>
  evaluateToolRules(rules(block), [tool], args);

describe("hermes-conduit approvals.tools rules", () => {
  it("lets ask outrank allow and a denied target stay blocked", () => {
    const block = {
      [TOOL]: "allow",
      "zz_policy_p*": "ask",
      [`${TOOL}(to=*@blocked.example)`]: "deny",
    };
    expect(verdict(block, TOOL, { to: "a@ok.example" }).verb).toBe("ask");
    expect(verdict(block, TOOL, { to: "x@BLOCKED.example" }).verb).toBe("deny");
    expect(verdict({ zz_policy_draft: "allow" }, "zz_policy_draft", {}).verb).toBe("allow");
  });

  it("previews the strictest verb, the deciding rules and every matching rule in order", () => {
    const block = {
      [TOOL]: "allow",
      "zz_*": "ask",
      [`${TOOL}(to=*@blocked.example)`]: "deny",
    };
    const asked = verdict(block, TOOL, { to: "a@ok.example" });
    expect(asked.verb).toBe("ask");
    expect(asked.deciding.map((r) => r.key)).toEqual(["zz_*"]);
    expect(asked.matched.map((r) => [r.key, r.verb])).toEqual([
      [TOOL, "allow"],
      ["zz_*", "ask"],
    ]);
    const blocked = verdict(block, TOOL, { to: "x@blocked.example" });
    expect(blocked.verb).toBe("deny");
    expect(blocked.deciding.map((r) => r.key)).toEqual([`${TOOL}(to=*@blocked.example)`]);
    expect(verdict(block, "read_file", { path: "x" }).verb).toBeNull();
  });

  it.each([
    "bad@blocked.example, ok@a.example",
    "ok@a.example; bad@blocked.example",
    "Bob <bad@BLOCKED.example>",
    ["ok@a.example", { email: "Bob <bad@blocked.example>" }],
    { primary: "ok@a.example", cc: ["bad@blocked.example"] },
    "  bad@blocked.example \n",
    '"Bob, Jr" <bad@blocked.example>',
    'ok@a.example, "Bob, Jr" <bad@blocked.example>',
    "bad@blocked.example (Bob, Jr)",
    '"Bob, Jr" <bad@blocked.example>, <<x',
    `${"ok@a.example, ".repeat(600)}"Bob, Jr" <bad@blocked.example>`,
    `"${"A".repeat(9000)}, Jr" <bad@blocked.example>`,
    `${"(".repeat(3000)}bad@blocked.example${")".repeat(3000)}`,
    "bad @ blocked.example",
    "Bob <bad@(c)blocked.example>",
    "Bob <bad@ (work) blocked.example>",
    "bad@blocked . example",
  ])("matches a denied recipient in any form it is passed: %#", (to) => {
    expect(verdict({ [`${TOOL}(to=*@blocked.example)`]: "deny" }, TOOL, { to }).verb).toBe("deny");
  });

  it("keeps unrelated and exact values apart", () => {
    const block = {
      [`${TOOL}(to=*@blocked.example)`]: "deny",
      [`${TOOL}(path=notes.txt)`]: "deny",
    };
    expect(verdict(block, TOOL, { to: "ok@a.example, Bob <bob@ok.example>" }).verb).toBeNull();
    expect(verdict(block, TOOL, { path: "notes.txt" }).verb).toBe("deny");
    expect(verdict(block, TOOL, { path: "notes.txt.bak" }).verb).toBeNull();
  });

  it("allows parentheses inside a rule value and rejects malformed rules", () => {
    const block = { "read_file(path=file(1).txt)": "deny" };
    expect(verdict(block, "read_file", { path: "file(1).txt" }).verb).toBe("deny");
    expect(verdict(block, "read_file", { path: "file.txt" }).verb).toBeNull();
    expect(verdict(block, "write_file", { path: "file(1).txt" }).verb).toBeNull();
    for (const malformed of ["foo(", "foo(path=x", "foo)"]) {
      expect(() => parseToolRule(malformed, "deny")).toThrow(ToolRulesUnavailable);
    }
  });

  it.each([
    [TOOL, "maybe"],
    ["", "deny"],
    ["   ", "deny"],
    [1, "deny"],
    [TOOL, 3],
  ])("refuses an unusable rule %#", (key, verb) => {
    expect(() => parseToolRule(key, verb)).toThrow(ToolRulesUnavailable);
  });

  it("stops matching at the first hit on large text", () => {
    const big = `${"x".repeat(2_000_000)}, bad@blocked.example`;
    const start = Date.now();
    expect(verdict({ [`${TOOL}(to=*@blocked.example)`]: "deny" }, TOOL, { to: big }).verb).toBe(
      "deny",
    );
    expect(Date.now() - start).toBeLessThan(5000);
  });
});

describe("tool rule matching (Amble)", () => {
  it("matches tool names and globs case-insensitively", () => {
    expect(verdict({ "mcp__gmail__*": "ask" }, "MCP__Gmail__send", {}).verb).toBe("ask");
    expect(verdict({ Bash: "deny" }, "bash", {}).verb).toBe("deny");
  });

  it("tries every name a request goes by", () => {
    const evaluation = evaluateToolRules(
      rules({ mcp__gmail__send: "deny" }),
      ["send", "mcp__gmail__send"],
      {},
    );
    expect(evaluation.verb).toBe("deny");
  });

  it("reads a missing argument as empty", () => {
    expect(verdict({ "send(to=)": "ask" }, "send", {}).verb).toBe("ask");
    expect(verdict({ "send(to=)": "ask" }, "send", { to: "a" }).verb).toBeNull();
  });

  it("supports ? and [set] in globs without backtracking blowup", () => {
    expect(globMatches("file1.txt", "file?.txt")).toBe(true);
    expect(globMatches("filea.txt", "file[0-9].txt")).toBe(false);
    expect(globMatches("filea.txt", "file[!0-9].txt")).toBe(true);
    expect(globMatches("a".repeat(5000), `${"*a".repeat(40)}b`)).toBe(false);
  });
});
