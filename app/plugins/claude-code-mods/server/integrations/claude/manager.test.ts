import { expect, test, vi } from "vitest";
import { createClaudeManager, createRunner, type ClaudeLaunch } from "./index.js";
import { MarketplaceSource, PluginIdentifier } from "../../../shared/contracts.js";

const launch: ClaudeLaunch = { command: "claude", args: [], env: {} };
const plugins = [
  {
    id: "example@catalog",
    version: "1.0.0",
    scope: "user",
    enabled: true,
    installPath: "private-host-path",
    mcpServers: { secret: "private-key" },
  },
];
const reply = (stdout: unknown, code = 0) => ({
  code,
  stdout: typeof stdout === "string" ? stdout : JSON.stringify(stdout),
});
test("projects only public metadata from native installations", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce(reply("2.1.287 (Claude Code)\n"))
    .mockResolvedValueOnce(reply(plugins));
  expect(await createClaudeManager(run).list(launch)).toEqual({
    version: "2.1.287",
    compatible: true,
    plugins: [{ id: "example@catalog", version: "1.0.0", scope: "user", enabled: true }],
  });
  expect(run.mock.calls.map((call) => call[1])).toEqual([
    ["--version"],
    ["plugin", "list", "--json"],
  ]);
});
test("old versions are unavailable without running plugin operations", async () => {
  const run = vi.fn().mockResolvedValue(reply("2.1.282 (Claude Code)"));
  expect(await createClaudeManager(run).list(launch)).toEqual({
    version: "2.1.282",
    compatible: false,
    plugins: [],
  });
  await expect(
    createClaudeManager(run).manage(launch, { action: "install", id: "example@catalog" }),
  ).rejects.toThrow("CLAUDE_MODS_UPDATE_REQUIRED");
  expect(run).toHaveBeenCalledTimes(2);
});
test.each([
  "--yes",
  "../plugin@market",
  "example@catalog;whoami",
  "example@$(whoami)",
  "a@b\n--yes",
])("rejects unsafe plugin identifier %s", (value) => {
  expect(PluginIdentifier.safeParse(value).success).toBe(false);
});
test.each([
  "--scope project",
  "./local",
  "https://user:secret@example.com/catalog",
  "https://example.com/$(whoami)",
  "https://example.com/a;whoami",
])("rejects unsafe marketplace %s", (value) => {
  expect(MarketplaceSource.safeParse(value).success).toBe(false);
});
test.each([
  "anthropics/claude-plugins-official",
  "org/repo#v1",
  "https://example.com/catalog.json",
])("accepts remote marketplace %s", (value) => {
  expect(MarketplaceSource.safeParse(value).success).toBe(true);
});
test("installs with exact arguments, explicit user scope and no blanket command approval", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce(reply("2.1.288"))
    .mockResolvedValueOnce(reply('some output\n{"outcome":"ok","command":"install"}'));
  await expect(
    createClaudeManager(run).manage(launch, { action: "install", id: "example@catalog" }),
  ).resolves.toEqual({ changed: true });
  expect(run.mock.calls[1]?.[1]).toEqual([
    "plugin",
    "install",
    "example@catalog",
    "--scope",
    "user",
    "--json",
  ]);
});
test("requires terminal review of marketplace-declared commands without exposing vendor output", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce(reply("2.1.287"))
    .mockResolvedValueOnce(
      reply({ outcome: "failed", shownCommand: { secret: "never-return" } }, 1),
    );
  await expect(
    createClaudeManager(run).manage(launch, { action: "install", id: "example@catalog" }),
  ).rejects.toThrow("CLAUDE_MODS_COMMAND_REVIEW_REQUIRED");
});
test.each(["project", "managed", "local", "synced"])(
  "does not mutate a %s installation",
  async (scope) => {
    const run = vi
      .fn()
      .mockResolvedValueOnce(reply("2.1.287"))
      .mockResolvedValueOnce(reply([{ ...plugins[0], scope }]));
    await expect(
      createClaudeManager(run).manage(launch, { action: "uninstall", id: "example@catalog" }),
    ).rejects.toThrow("CLAUDE_MODS_SCOPE_DENIED");
    expect(run).toHaveBeenCalledTimes(2);
  },
);

test.each(["skills-dir", "inline", "synced", "builtin"])(
  "does not treat a native %s entry as a user marketplace installation",
  async (source) => {
    const run = vi
      .fn()
      .mockResolvedValueOnce(reply("2.1.287"))
      .mockResolvedValueOnce(reply([{ ...plugins[0], id: `example@${source}` }]));
    await expect(
      createClaudeManager(run).manage(launch, { action: "uninstall", id: `example@${source}` }),
    ).rejects.toThrow("CLAUDE_MODS_SCOPE_DENIED");
    expect(run).toHaveBeenCalledTimes(2);
  },
);
test("fails closed for malformed list output", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce(reply("2.1.287"))
    .mockResolvedValueOnce(reply("private-key private-host-path"));
  await expect(createClaudeManager(run).list(launch)).rejects.toThrow(
    "CLAUDE_MODS_INVALID_RESPONSE",
  );
});

test("removing a user installation keeps plugin data and requires native confirmation", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce(reply("2.1.287"))
    .mockResolvedValueOnce(reply(plugins))
    .mockResolvedValueOnce(reply({ outcome: "ok", command: "uninstall" }));
  await expect(
    createClaudeManager(run).manage(launch, { action: "uninstall", id: "example@catalog" }),
  ).resolves.toEqual({ changed: true });
  expect(run.mock.calls[2]?.[1]).toEqual([
    "plugin",
    "uninstall",
    "example@catalog",
    "--scope",
    "user",
    "--keep-data",
    "--json",
  ]);
});

test.each([
  reply({ outcome: "failed", message: "private-vendor-diagnostic" }),
  reply({ outcome: "ok" }, 1),
  reply("not-json"),
])("does not report unconfirmed changes as success", async (result) => {
  const run = vi.fn().mockResolvedValueOnce(reply("2.1.287")).mockResolvedValueOnce(result);
  await expect(
    createClaudeManager(run).manage(launch, { action: "install", id: "example@catalog" }),
  ).rejects.toThrow("CLAUDE_MODS_CHANGE_FAILED");
});
test("adds the reviewed marketplace at user scope", async () => {
  const run = vi.fn().mockResolvedValueOnce(reply("2.1.287")).mockResolvedValueOnce(reply("ok"));
  await expect(createClaudeManager(run).addMarketplace(launch, "org/catalog")).resolves.toEqual({
    added: true,
  });
  expect(run.mock.calls[1]?.[1]).toEqual([
    "plugin",
    "marketplace",
    "add",
    "org/catalog",
    "--scope",
    "user",
  ]);
});
test("runner preserves arguments without shell interpolation", async () => {
  const runner = createRunner(new AbortController().signal);
  const text = "literal $(whoami); & <>";
  const result = await runner(
    {
      command: process.execPath,
      args: ["-e", "process.stdout.write(process.argv[1])", "--"],
      env: process.env,
    },
    [text],
  );
  expect(result).toEqual({ code: 0, stdout: text });
});
test("runner bounds output and aborts owned processes", async () => {
  const controller = new AbortController();
  const runner = createRunner(controller.signal);
  await expect(
    runner(
      {
        command: process.execPath,
        // Keep the fixture alive until the runner owns its termination. A natural
        // exit can race Windows taskkill and correctly produce unknown cleanup.
        args: ["-e", "process.stdout.write('x'.repeat(2*1024*1024));setTimeout(()=>{},10000)"],
        env: process.env,
      },
      [],
    ),
  ).rejects.toThrow("CLAUDE_MODS_OUTPUT_LIMIT");
  const pending = runner(
    { command: process.execPath, args: ["-e", "setTimeout(()=>{},10000)"], env: process.env },
    [],
  );
  controller.abort();
  await expect(pending).rejects.toThrow("CLAUDE_MODS_UNAVAILABLE");
});
