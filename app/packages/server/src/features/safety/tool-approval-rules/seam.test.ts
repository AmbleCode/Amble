// Amble-written tests for the permission seam, the dry run and the Claude hook. The rules file is a
// real file in a temporary Amble home.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import { createToolRulesPreToolUseHook } from "./claude-hook.js";
import {
  applyToolApprovalRules,
  clampToolRuleResponse,
  displayInvocation,
  explainToolCall,
  toolRuleMetadataOf,
} from "./seam.js";
import { putToolRule, readToolRules, removeToolRule, TOOL_RULES_FILE } from "./store.js";

const dirs: string[] = [];
function home(file?: unknown): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "tool-rules-"));
  dirs.push(dir);
  if (file !== undefined) {
    writeFileSync(
      path.join(dir, TOOL_RULES_FILE),
      typeof file === "string" ? file : JSON.stringify(file),
    );
  }
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function request(overrides: Partial<AgentPermissionRequest> = {}): AgentPermissionRequest {
  return {
    id: "r1",
    provider: "claude",
    name: "mcp__gmail__send",
    kind: "tool",
    input: { to: "a@ok.example" },
    suggestions: [{ type: "addRules", behavior: "allow" }],
    actions: [
      { id: "reject", label: "Deny", behavior: "deny" },
      { id: "accept", label: "Allow", behavior: "allow" },
      { id: "always", label: "Always allow", behavior: "allow" },
    ],
    ...overrides,
  };
}
const tools = (value: Record<string, string>) => ({ version: 1, tools: value });

describe("applyToolApprovalRules", () => {
  it("does nothing without a rules file or a matching rule", () => {
    expect(applyToolApprovalRules(request(), { home: home(), mayAutoAllow: true }).kind).toBe(
      "none",
    );
    const other = home(tools({ "other*": "deny" }));
    expect(applyToolApprovalRules(request(), { home: other, mayAutoAllow: true }).kind).toBe(
      "none",
    );
  });

  it("answers deny with the rule named", () => {
    const decision = applyToolApprovalRules(request(), {
      home: home(tools({ "mcp__gmail__send(to=*@ok.example)": "deny" })),
      mayAutoAllow: true,
    });
    expect(decision).toMatchObject({ kind: "respond", verdict: "deny" });
    if (decision.kind === "respond" && decision.response.behavior === "deny") {
      expect(decision.response.message).toContain("mcp__gmail__send(to=*@ok.example)");
    }
  });

  it("answers allow with the one-time action, and never when it may not auto-allow", () => {
    const h = home(tools({ "mcp__gmail__*": "allow" }));
    const decision = applyToolApprovalRules(request(), { home: h, mayAutoAllow: true });
    expect(decision).toEqual({
      kind: "respond",
      verdict: "allow",
      response: { behavior: "allow", selectedActionId: "accept" },
    });
    expect(applyToolApprovalRules(request(), { home: h, mayAutoAllow: false }).kind).toBe("none");
  });

  it("lets the dangerous-command floor outrank an allow rule", () => {
    const flagged = request({
      name: "Bash",
      input: { command: "rm -rf /" },
      metadata: { dangerousCommand: { tier: "hardline", floor: true, rules: [] } },
    });
    expect(
      applyToolApprovalRules(flagged, { home: home(tools({ Bash: "allow" })), mayAutoAllow: true })
        .kind,
    ).toBe("none");
  });

  it("annotates ask in place, removes the ways to remember the answer and clamps an Always", () => {
    const subject = request({ description: "Send mail" });
    const decision = applyToolApprovalRules(subject, {
      home: home(tools({ "mcp__gmail__*": "ask", mcp__gmail__send: "allow" })),
      mayAutoAllow: true,
    });
    expect(decision.kind).toBe("ask");
    expect(subject.suggestions).toBeUndefined();
    expect(subject.actions?.map((a) => a.id)).toEqual(["reject", "accept"]);
    expect(subject.description).toContain('"mcp__gmail__*"');
    expect(toolRuleMetadataOf(subject)?.rules).toEqual(["mcp__gmail__*"]);
    expect(
      clampToolRuleResponse(subject, {
        behavior: "allow",
        selectedActionId: "always",
        updatedPermissions: [{ type: "addRules" }],
      }),
    ).toEqual({ behavior: "allow", selectedActionId: "accept" });
  });

  it("never judges plans, questions or other prompts", () => {
    const h = home(tools({ "*": "deny" }));
    for (const kind of ["plan", "question", "mode", "other"] as const) {
      expect(applyToolApprovalRules(request({ kind }), { home: h, mayAutoAllow: true }).kind).toBe(
        "none",
      );
    }
  });

  it.each([
    "not json",
    "[]",
    JSON.stringify({ tools: [] }),
    JSON.stringify(tools({ x: "maybe" })),
    JSON.stringify(tools({ "": "deny" })),
    JSON.stringify(tools({ "foo(": "deny" })),
  ])("blocks when the rules cannot be understood: %#", (file) => {
    const decision = applyToolApprovalRules(request(), { home: home(file), mayAutoAllow: true });
    expect(decision).toMatchObject({ kind: "respond", verdict: "unavailable" });
    if (decision.kind === "respond" && decision.response.behavior === "deny") {
      // Raw file text stays out of the message the model reads.
      expect(decision.response.message).not.toContain("maybe");
    }
  });

  it("treats an empty map as no policy", () => {
    expect(
      applyToolApprovalRules(request(), { home: home(tools({})), mayAutoAllow: true }).kind,
    ).toBe("none");
  });
});

describe("explainToolCall", () => {
  it("previews the verdict, the deciding rules and redacts the arguments", () => {
    const h = home(tools({ mcp__gmail__send: "allow", "mcp__*": "ask" }));
    const secret = "sk-proj-abcdefghijklmnopqrstuvwxyz0123456789";
    const result = explainToolCall(h, "mcp__gmail__send", { to: "alice", api_key: secret });
    expect(result.verdict).toBe("ask");
    expect(result.decidingRules).toEqual(["mcp__*"]);
    expect(result.matched).toEqual([
      { rule: "mcp__gmail__send", verb: "allow" },
      { rule: "mcp__*", verb: "ask" },
    ]);
    expect(result.invocation).not.toContain(secret);
    expect(explainToolCall(h, "read_file", {}).verdict).toBe("allow");
  });

  it("previews an unreadable file as deny, as the seam would", () => {
    expect(explainToolCall(home("nope"), "x", {}).verdict).toBe("deny");
  });

  it("redacts before it truncates", () => {
    const secret = `sk-proj-0123456789AbCdEfGhIjKlMnOpQrStUvWxYzNbY34567890123456789`;
    const shown = displayInvocation("t", { a: "x".repeat(552), body: secret });
    expect(shown).not.toContain("NbY3");
  });
});

describe("rules file", () => {
  it("adds, replaces and removes rules, and never overwrites a file it cannot read", async () => {
    const h = home();
    expect(await putToolRule(h, "send*", "ask")).toEqual({ ok: true });
    expect(await putToolRule(h, "send*", "deny")).toEqual({ ok: true });
    expect(readToolRules(h).entries).toEqual([["send*", "deny"]]);
    expect(await putToolRule(h, "bad(", "deny")).toEqual({ ok: false, reason: "invalid" });
    expect(await removeToolRule(h, "send*")).toEqual({ ok: true });
    expect(readToolRules(h).entries).toEqual([]);
    const broken = home("{");
    expect(await putToolRule(broken, "x", "ask")).toEqual({ ok: false, reason: "unreadable" });
    expect(await removeToolRule(broken, "x")).toEqual({ ok: false, reason: "unreadable" });
  });
});

describe("Claude pre-tool hook", () => {
  const input = (tool_name: string, tool_input: unknown) => ({
    hook_event_name: "PreToolUse",
    tool_name,
    tool_input,
  });
  it("denies and asks from the rules, and leaves everything else alone", async () => {
    const h = home(tools({ "Bash(command=rm *)": "deny", Write: "ask" }));
    const hook = createToolRulesPreToolUseHook(() => h);
    expect(await hook(input("Bash", { command: "rm -rf x" }))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
    expect(await hook(input("Write", { file_path: "a" }))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "ask" },
    });
    expect(await hook(input("Bash", { command: "ls" }))).toEqual({});
    expect(await hook({ hook_event_name: "PostToolUse", tool_name: "Write" })).toEqual({});
  });

  it("denies when the rules cannot be read", async () => {
    const hook = createToolRulesPreToolUseHook(() => home("{"));
    expect(await hook(input("Read", {}))).toMatchObject({
      hookSpecificOutput: { permissionDecision: "deny" },
    });
  });
});
