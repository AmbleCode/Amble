// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import test from "node:test";
import { fileURLToPath } from "node:url";
import pino from "pino";
import {
  builtinPlugins,
  resolveBuiltinPluginsRoot,
} from "../packages/server/dist/server/server/plugins/builtin/index.js";
import { compilePlugin } from "../packages/server/dist/server/server/plugins/compiler.js";
import { resolveEntryPaths } from "../packages/server/dist/server/server/plugins/entries.js";
import { readPluginManifest } from "../packages/server/dist/server/server/plugins/manifest.js";
import { PluginRuntime } from "../packages/server/dist/server/server/plugins/runtime.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packagedRoot = path.join(repoRoot, "packages/server/dist/server/builtin-plugins");

async function filesUnder(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await filesUnder(entryPath)));
    else found.push(entryPath);
  }
  return found;
}

test("the packaged payload keeps compiler declarations but uses compiled entry points", async () => {
  // packages/desktop/electron-builder.yml excludes every `@getpaseo` TypeScript
  // file from app.asar. A TypeScript payload therefore reaches an installed host
  // with its entry points removed and every built-in plugin fails to start, so the
  // payload this directory ships has to be compiled output.
  const builder = await readFile(
    path.join(repoRoot, "packages/desktop/electron-builder.yml"),
    "utf8",
  );
  assert.match(builder, /!node_modules\/@getpaseo\/\*\*\/\*\.\{ts,tsx,mts,cts\}/);

  assert.match(builder, /from: \.\.\/server\/dist\/server\/builtin-plugins\s+to: builtin-plugins/);
  const typescript = (await filesUnder(packagedRoot)).filter(
    (file) => /\.[cm]?tsx?$/.test(file) && !file.endsWith(".d.ts"),
  );
  assert.deepEqual(
    typescript.map((file) => path.relative(packagedRoot, file)),
    [],
  );
});

test("built output compiles and starts every listed built-in outside the checkout", async () => {
  assert.equal(resolveBuiltinPluginsRoot(), packagedRoot);
  const { version } = JSON.parse(
    await readFile(path.join(repoRoot, "packages/server/package.json"), "utf8"),
  );
  const settingsDirectory = await mkdtemp(path.join(os.tmpdir(), "builtin-dist-settings-"));
  const isolatedPlugins = path.join(settingsDirectory, "builtin-plugins");
  const runtime = new PluginRuntime(pino({ level: "silent" }), version, { settingsDirectory });
  runtime.bindPaseoSessionHost({
    async attachPluginSocket(_pluginId, socket) {
      const closed = new Promise((resolve) => socket.once("close", resolve));
      socket.on("message", (data) => {
        if (typeof data !== "string") return;
        const message = JSON.parse(data);
        if (message.type !== "hello") return;
        socket.send(
          JSON.stringify({
            type: "session",
            message: {
              type: "status",
              payload: {
                status: "server_info",
                serverId: "builtin-dist-test",
                hostname: "builtin-dist-test",
                version,
                features: {},
              },
            },
          }),
        );
      });
      return { closed };
    },
  });
  try {
    // Physical packaged resources cannot resolve dependencies from repository
    // ancestors or app.asar. Reproduce that lookup environment here.
    await cp(packagedRoot, isolatedPlugins, { recursive: true });
    for (const id of builtinPlugins) {
      const directory = path.join(isolatedPlugins, id);
      assert.equal((await readPluginManifest(directory)).id, id);
      const bundles = await compilePlugin(
        await resolveEntryPaths(directory, { allowCompiledEntries: true }),
      );
      assert.ok(bundles.serverBundle, `${id} must compile a server bundle`);
      await runtime.startBuiltinPlugin({ id, directory });
      assert.ok(runtime.catalog().some((plugin) => plugin.id === id));
      if (id.endsWith("-usage-source")) {
        const sourceId = id.slice(0, -"-usage-source".length);
        assert.ok(
          runtime.getUsageSourceRegistrations(id).some((source) => source.id === sourceId),
          `${id} must register usage source ${sourceId}`,
        );
      }
    }
  } finally {
    await runtime.stopAll();
    await rm(settingsDirectory, { recursive: true, force: true });
  }
});
