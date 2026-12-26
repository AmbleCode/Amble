// Cases adapted from Hermes Agent tests/tui_gateway/test_approval_expired_rule_save.py (MIT,
// Copyright (c) 2025 Nous Research) at commit 0b5663e34, plus Amble-written cases.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import {
  listExpiredPrompts,
  recordExpiredPrompt,
  resetExpiredPromptsForTest,
  ruleProposal,
  saveExpiredAsRule,
} from "./expired.js";
import { readToolRules, TOOL_RULES_FILE } from "./store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const dirs: string[] = [];
function home(tools?: Record<string, string>): string {
  const dir = createTempDirSync("expired-rules-");
  dirs.push(dir);
  if (tools) writeFileSync(path.join(dir, TOOL_RULES_FILE), JSON.stringify({ version: 1, tools }));
  return dir;
}
beforeEach(() => resetExpiredPromptsForTest());
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

function request(
  id: string,
  overrides: Partial<AgentPermissionRequest> = {},
): AgentPermissionRequest {
  return {
    id,
    provider: "claude",
    name: "mcp__notes__append",
    kind: "tool",
    input: { text: "hi" },
    suggestions: [{ type: "addRules" }],
    ...overrides,
  };
}

describe("hermes-conduit save a rule from an expired prompt", () => {
  it("offers no proposal when always was not on offer, for a floored command or in a shared chat", () => {
    expect(ruleProposal(request("a", { suggestions: undefined }))).toBeNull();
    expect(
      ruleProposal(
        request("b", {
          metadata: { dangerousCommand: { tier: "hardline", floor: true, rules: [] } },
        }),
      ),
    ).toBeNull();
    expect(ruleProposal(request("c", { metadata: { workspaceShare: true } }))).toBeNull();
    expect(ruleProposal(request("d", { kind: "plan" }))).toBeNull();
  });

  it("saves the proposal as an allow rule once, and never runs the old call", async () => {
    const h = home();
    recordExpiredPrompt("agent-1", request("r1"));
    expect(listExpiredPrompts().map((e) => e.proposal)).toEqual(["mcp__notes__append"]);
    expect(await saveExpiredAsRule(h, "agent-1", "r1")).toEqual({
      status: "saved",
      rule: "mcp__notes__append",
    });
    expect(readToolRules(h).entries).toEqual([["mcp__notes__append", "allow"]]);
    expect(await saveExpiredAsRule(h, "agent-1", "r1")).toEqual({
      status: "already_covered",
      rule: "mcp__notes__append",
    });
    expect(listExpiredPrompts()).toEqual([]);
  });

  it("narrows a shell command to that exact command with its wildcards escaped", async () => {
    const h = home();
    recordExpiredPrompt(
      "agent-1",
      request("r2", {
        name: "Bash",
        input: { command: "ls *.txt" },
        detail: { type: "shell", command: "ls *.txt" },
      }),
    );
    expect(listExpiredPrompts()[0]?.proposal).toBe("Bash(command=ls [*].txt)");
    await saveExpiredAsRule(h, "agent-1", "r2");
    expect(readToolRules(h).rules?.[0]?.value).toBe("ls [*].txt");
  });

  it("refuses an unknown request and one the owner's stricter rule already covers", async () => {
    expect(await saveExpiredAsRule(home(), "agent-1", "nope")).toEqual({ status: "unknown" });
    const h = home({ "mcp__notes__*": "ask" });
    recordExpiredPrompt("agent-1", request("r3"));
    expect(await saveExpiredAsRule(h, "agent-1", "r3")).toEqual({ status: "not_allowed" });
    expect(readToolRules(h).entries).toEqual([["mcp__notes__*", "ask"]]);
  });

  it("does not write over a rules file it cannot read, and the record stays saveable", async () => {
    const h = home();
    writeFileSync(path.join(h, TOOL_RULES_FILE), "{");
    recordExpiredPrompt("agent-1", request("r4"));
    expect(await saveExpiredAsRule(h, "agent-1", "r4")).toEqual({ status: "not_saved" });
    expect(listExpiredPrompts()).toHaveLength(1);
  });

  it("keeps at most 8 per chat and 30 minutes", () => {
    for (let i = 0; i < 10; i += 1) recordExpiredPrompt("agent-1", request(`r${i}`), 1000);
    expect(listExpiredPrompts(1000)).toHaveLength(8);
    expect(listExpiredPrompts(1000 + 30 * 60 * 1000 + 1)).toHaveLength(0);
  });
});
