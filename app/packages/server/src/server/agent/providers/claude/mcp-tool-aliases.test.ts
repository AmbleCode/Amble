import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { applyClaudeMcpToolAliases, legacyClaudeSettingsAliases } from "./mcp-tool-aliases.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const owned: string[] = [];
afterEach(async () => {
  for (const dir of owned.splice(0)) await removeTempDir(dir);
});

test.each([
  "mcp__paseo__.*|Read",
  "mcp__paseo__read|mcp__amble__read|Read",
  "mcp__paseo__read|mcp__lyre__read|Read",
])(
  "legacy hook matcher %s runs once for either namespace and preserves command/input text",
  (matcher) => {
    const command = "echo mcp__paseo__read";
    const source = { hooks: { PreToolUse: [{ matcher, hooks: [{ type: "command", command }] }] } };
    const aliases = legacyClaudeSettingsAliases(source);
    const added = aliases.hooks!.PreToolUse![0];
    expect(added.hooks).toEqual(source.hooks.PreToolUse[0].hooks);
    for (const name of ["mcp__paseo__read", "mcp__amble__read", "Read"])
      expect([matcher, added.matcher!].filter((rule) => new RegExp(rule).test(name))).toHaveLength(
        1,
      );
    expect(new RegExp(added.matcher!).test("mcp__amble_remote__read")).toBe(false);
    expect(source.hooks.PreToolUse[0].matcher).toBe(matcher);
  },
);

test("mirrors allow, ask and deny without copying env or unrelated settings", () => {
  expect(
    legacyClaudeSettingsAliases({
      env: { TOKEN: "fixture-only" },
      model: "saved",
      permissions: {
        allow: ["mcp__paseo__list_agents", "Read"],
        ask: ["mcp__paseo__create_agent"],
        deny: ["mcp__paseo__*", "Bash(*)"],
      },
    }),
  ).toEqual({
    permissions: {
      allow: ["mcp__amble__list_agents"],
      ask: ["mcp__amble__create_agent"],
      deny: ["mcp__amble__*"],
    },
  });
});

test.each([
  "mcp__paseo__(read)\\1",
  "mcp__paseo__(?<tool>read)",
  "mcp__paseo__(?<tool>read)\\k<tool>",
  "mcp__paseo__[",
])("unsupported hook regex fails closed instead of changing capture semantics: %s", (matcher) => {
  expect(() =>
    legacyClaudeSettingsAliases({
      hooks: {
        PreToolUse: [{ matcher, hooks: [{ type: "command", command: "fixture-private-command" }] }],
      },
    }),
  ).toThrow("INVALID_CONFIG: Review the legacy Amble tool hook matcher before launching.");
});

test("ordinary capture groups and lookbehind preserve regex matching without duplicate execution", () => {
  const matcher = "(?<!external_)mcp__paseo__(read|write)$";
  const aliases = legacyClaudeSettingsAliases({
    hooks: {
      PreToolUse: [{ matcher, hooks: [] }],
    },
  });
  const added = new RegExp(aliases.hooks!.PreToolUse![0].matcher!);
  expect(added.test("mcp__amble__read")).toBe(true);
  expect(added.test("external_mcp__amble__read")).toBe(false);
  expect(added.test("mcp__paseo__read")).toBe(false);
});

test.each(["mcp__paseo__read", "mcp__paseo__read, Write", "mcp__paseo__read|Write"])(
  "exact native hook lists retain whole-name matching: %s",
  (matcher) => {
    const aliases = legacyClaudeSettingsAliases({
      hooks: {
        PreToolUse: [{ matcher, hooks: [] }],
        SubagentStart: [{ matcher, hooks: [] }],
      },
    });
    const regex = new RegExp(aliases.hooks!.PreToolUse![0].matcher!);
    expect(regex.test("mcp__amble__read")).toBe(true);
    expect(regex.test("mcp__amble__read_agent")).toBe(false);
    expect(regex.test("prefix_mcp__amble__read")).toBe(false);
    expect(regex.test("Write")).toBe(false);
    expect(aliases.hooks!.SubagentStart).toBeUndefined();
  },
);

test("projects saved user, project, local and inline rules without writing their files", async () => {
  const dir = await createTempDir("amble-mcp-alias-", { cleanup: "manual" });
  owned.push(dir);
  const configDir = path.join(dir, "home");
  const cwd = path.join(dir, "project");
  await mkdir(configDir);
  await mkdir(path.join(cwd, ".claude"), { recursive: true });
  const files = [
    path.join(configDir, "settings.json"),
    path.join(cwd, ".claude", "settings.json"),
    path.join(cwd, ".claude", "settings.local.json"),
  ];
  const contents = files.map(
    (_, i) =>
      (i === 0 ? "\uFEFF" : "") +
      JSON.stringify({ permissions: { deny: [`mcp__paseo__deny_${i}`] } }),
  );
  for (const [i, file] of files.entries()) await writeFile(file, contents[i]);
  const result = await applyClaudeMcpToolAliases(
    {
      cwd,
      allowedTools: ["Read", "mcp__paseo__list_agents"],
      disallowedTools: ["mcp__paseo__kill_agent"],
      settings: { permissions: { ask: ["mcp__paseo__create_agent"] } },
    },
    configDir,
  );
  expect(result.allowedTools).toEqual([
    "Read",
    "mcp__paseo__list_agents",
    "mcp__amble__list_agents",
  ]);
  expect(result.disallowedTools).toEqual(["mcp__paseo__kill_agent", "mcp__amble__kill_agent"]);
  expect(result.settings).toEqual({
    permissions: {
      deny: ["mcp__amble__deny_0", "mcp__amble__deny_1", "mcp__amble__deny_2"],
      ask: ["mcp__paseo__create_agent", "mcp__amble__create_agent"],
    },
  });
  for (const [i, file] of files.entries()) expect(await readFile(file, "utf8")).toBe(contents[i]);
});

test("unreadable or malformed settings fail closed with redacted diagnostics", async () => {
  const dir = await createTempDir("amble-mcp-alias-", { cleanup: "manual" });
  owned.push(dir);
  await writeFile(path.join(dir, "settings.json"), "fixture-private-invalid-json");
  await expect(applyClaudeMcpToolAliases({ cwd: dir }, dir)).rejects.toThrow(
    "INVALID_CONFIG: Claude settings could not be checked for legacy Amble tool rules.",
  );
});

test("an empty inline settings string behaves like absent settings", async () => {
  const dir = await createTempDir("amble-mcp-alias-", { cleanup: "manual" });
  owned.push(dir);
  const result = await applyClaudeMcpToolAliases({ cwd: dir, settings: "" }, dir);
  expect(result.settings).toBe("");
  await expect(
    applyClaudeMcpToolAliases({ cwd: dir, settings: "settings.json" }, dir),
  ).rejects.toThrow("INVALID_CONFIG");
});
