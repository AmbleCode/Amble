import { expect, test } from "vitest";
import { openRuntimeInspection } from "./index.js";

const at = "2026-10-22T12:00:00.000Z";
const init = (session_id = "root", skills: unknown = ["review:code"]) => ({
  type: "system",
  subtype: "init",
  session_id,
  skills,
  tools: ["Read", "mcp__amble__tools"],
  claude_code_version: "2.1.287",
  apiKeySource: "secret",
  cwd: "/private",
});
const hook = (outcome: unknown, hook_id = "one", session_id = "root") => ({
  type: "system",
  subtype: "hook_response",
  hook_id,
  session_id,
  hook_event: "SessionStart",
  hook_name: "C:/private/token --secret",
  output: "secret",
  stderr: "credential",
  outcome,
});

test("native enumeration retains disabled/unknown enablement and redacts paths without loading claims", () => {
  const report = openRuntimeInspection("/app", () => at);
  report.observeThreadResponse({}, "root");
  report.observeCodexSkills(
    [
      { name: "enabled", path: "/app/.agents/skills/enabled/SKILL.md", enabled: true },
      { name: "disabled", path: "/private/secret/SKILL.md", enabled: false },
      { name: "old", path: "/app/.codex/skills/old/SKILL.md" },
      { name: "old", path: "/app/.codex/skills/old/SKILL.md" },
    ],
    "root",
    at,
  );
  expect(report.snapshot("root")?.components?.skills).toEqual({
    observedAt: at,
    entries: [
      {
        name: "enabled",
        enabled: true,
        source: { scope: "project", label: ".agents/skills/enabled/SKILL.md" },
      },
      {
        name: "disabled",
        enabled: false,
        source: { scope: "external", label: "Outside workspace" },
      },
      {
        name: "old",
        enabled: null,
        source: { scope: "project", label: ".codex/skills/old/SKILL.md" },
      },
    ],
  });
  expect(JSON.stringify(report.snapshot("root"))).not.toMatch(/private|secret|duplicate|loaded/);
  for (const entries of [null, [{ name: "https://secret", path: "/app" }], Array(101).fill({})]) {
    report.observeCodexSkills(entries, "root");
    expect(report.snapshot("root")?.components?.skills).toBeUndefined();
  }
  report.observeCodexSkills([], "root");
  expect(report.snapshot("root")?.components?.skills?.entries).toEqual([]);
});

test("same-name native roots retain conflicting enablement and safe sources without choosing precedence", () => {
  const report = openRuntimeInspection("/app", () => at);
  report.observeThreadResponse({}, "root");
  report.observeCodexSkills(
    [
      { name: "review", enabled: false, path: "/private/user/skills/review/SKILL.md" },
      { name: "review", enabled: true, path: "/app/.agents/skills/review/SKILL.md" },
      { name: "review", path: "/app/.codex/skills/review/SKILL.md" },
      { name: "review", enabled: true, path: "/app/.agents/skills/review/SKILL.md" },
      { name: "review", enabled: true, path: "/private/other/skills/review/SKILL.md" },
    ],
    "root",
  );
  expect(report.snapshot("root")?.components?.skills?.entries).toEqual([
    { name: "review", enabled: false, source: { scope: "external", label: "Outside workspace" } },
    {
      name: "review",
      enabled: true,
      source: { scope: "project", label: ".agents/skills/review/SKILL.md" },
    },
    {
      name: "review",
      enabled: null,
      source: { scope: "project", label: ".codex/skills/review/SKILL.md" },
    },
    { name: "review", enabled: true, source: { scope: "external", label: "Outside workspace" } },
  ]);
  expect(JSON.stringify(report.snapshot("root"))).not.toMatch(/private|user\/skills|other\/skills/);
});

test("Claude init and hook observations are bounded metadata, not effective trust or auto-memory", () => {
  const report = openRuntimeInspection("/app", () => at);
  report.observeClaudeInit(init(), "root", {
    settingSources: ["user", "project", "local"],
    hookEvents: ["Stop"],
  });
  expect(report.snapshot("root")).toMatchObject({
    engineVersion: "2.1.287",
    components: {
      skills: { entries: [{ name: "review:code", enabled: null }] },
      settingSources: ["user", "project", "local"],
      configuredHookEvents: ["Stop"],
      reportedTools: ["Read", "mcp__amble__tools"],
    },
  });
  expect(report.observeClaudeHook(hook("error"), "root")).toBe(true);
  expect(report.observeClaudeHook(hook("error"), "root")).toBe(false);
  expect(report.observeClaudeHook(hook("success", "child", "child"), "root")).toBe(false);
  expect(report.observeClaudeHook(hook("toString", "invalid"), "root")).toBe(false);
  expect(report.snapshot("root")?.components?.hookEvents).toEqual([
    { event: "SessionStart", outcome: "failed", observedAt: at },
  ]);
  expect(JSON.stringify(report.snapshot("root"))).not.toMatch(
    /secret|credential|private|autoMemory|trust|loaded/,
  );
  report.observeClaudeInit(init("root", ["bad\nsecret"]), "root");
  expect(report.snapshot("root")?.components?.skills).toBeUndefined();
});

test("native skill invocation is separate from enumeration/loading and cannot cross session boundaries", () => {
  const report = openRuntimeInspection("/app", () => at);
  report.observeClaudeInit(init(), "root");
  const message = {
    type: "assistant",
    session_id: "root",
    message: {
      content: [
        {
          type: "tool_use",
          name: "Skill",
          id: "call",
          input: { skill: "review:code", args: "secret" },
        },
      ],
    },
  };
  expect(report.observeClaudeSkillInvocation(message, "root")).toBe(true);
  expect(report.observeClaudeSkillInvocation(message, "root")).toBe(false);
  expect(report.observeSkillInvocation("other", "call2", "child")).toBe(false);
  expect(report.snapshot("root")?.components?.skillInvocations).toEqual([
    { name: "review:code", observedAt: at },
  ]);
  report.observeClaudeInit(init("new", []), "new");
  expect(report.snapshot("root")).toBeUndefined();
  expect(report.snapshot("new")?.components?.skillInvocations).toEqual([]);
  expect(report.snapshot("new")?.components?.hookEvents).toEqual([]);
  expect(report.observeClaudeHook(hook("success"), "new")).toBe(false);
  report.clear();
  expect(report.snapshot("new")).toBeUndefined();
});

test("new observations cap and detach values, and repeated thread metadata preserves components", () => {
  const report = openRuntimeInspection("/app", () => at);
  report.observeClaudeInit(init(), "root");
  for (let i = 0; i < 60; i++) {
    report.observeClaudeHook({ ...hook("success", String(i)), hook_event: `Event${i}` }, "root");
    report.observeSkillInvocation(`skill${i}`, String(i), "root");
  }
  report.observeThreadResponse({}, "root");
  expect(report.snapshot("root")?.components?.hookEvents).toHaveLength(50);
  expect(report.snapshot("root")?.components?.skillInvocations).toHaveLength(50);
  report.snapshot("root")!.components!.hookEvents.length = 0;
  expect(report.snapshot("root")?.components?.hookEvents).toHaveLength(50);
});
