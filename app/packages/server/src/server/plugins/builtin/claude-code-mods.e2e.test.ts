import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { BuiltinPluginLoader, resolveBuiltinPluginsRoot } from "./index.js";
import { createTestPaseoDaemon } from "../../test-utils/paseo-daemon.js";
import { DaemonClient } from "../../test-utils/daemon-client.js";

test("bundled Claude manager uses the selected daemon's configured CLI without enabling custom Amble plugins", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-claude-mods-"));
  const script = path.join(root, "fake-claude.cjs");
  await writeFile(
    script,
    `const args = process.argv.slice(2); if(args[0] === '--version') console.log('2.1.287 (Claude Code)'); else if(args.join(' ') === 'plugin list --json') console.log(JSON.stringify([{id:'fixture@catalog',version:'1.0.0',scope:'user',enabled:true,installPath:'private-path'}])); else {console.error('unexpected command');process.exitCode=1;}`,
  );
  const daemon = await createTestPaseoDaemon({
    pluginsEnabled: false,
    builtinPlugins: new BuiltinPluginLoader(resolveBuiltinPluginsRoot(), ["claude-code-mods"]),
  });
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
  try {
    await client.connect();
    await client.patchDaemonConfig({
      providers: { claude: { command: [process.execPath, script] } },
    });
    expect((await client.getPluginCatalog()).map(({ id }) => id)).toContain("claude-code-mods");
    expect(await client.listPlugins()).toEqual([]);
    expect(await client.invokePluginRpc("claude-code-mods", "list", {})).toEqual({
      version: "2.1.287",
      compatible: true,
      plugins: [{ id: "fixture@catalog", version: "1.0.0", scope: "user", enabled: true }],
    });
    await expect(
      client.invokePluginRpc("claude-code-mods", "manage", { action: "install", id: "--yes" }),
    ).rejects.toThrow();
  } finally {
    await client.close();
    await daemon.close();
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
