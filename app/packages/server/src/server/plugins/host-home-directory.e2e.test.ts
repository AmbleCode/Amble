import { resolveDaemonVersion } from "../daemon-version.js";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestAmbleDaemon } from "../test-utils/amble-daemon.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

test("a plugin sees the Amble home next to its private data directory", async () => {
  const root = await realpath(await createTempDir("plugin-home-", { cleanup: "manual" }));
  onTestFinished(() => removeTempDir(root));
  const directory = path.join(root, "plugin");
  await mkdir(directory, { recursive: true });
  await writeFile(
    path.join(directory, "amble-plugin.json"),
    JSON.stringify({
      id: "home-probe",
      requirements: { amble: `>=${resolveDaemonVersion(import.meta.url)}` },
    }),
  );
  await writeFile(
    path.join(directory, "index.server.ts"),
    `import { defineRpc } from "@amble/plugin";
import { z } from "zod";
const where = defineRpc({
  name: "where",
  input: z.object({}),
  output: z.object({ home: z.string().optional(), data: z.string().optional() }),
});
export default function(server) {
  server.handle(where, () => ({
    home: server.host?.homeDirectory,
    data: server.host?.dataDirectory,
  }));
  return () => {};
}`,
  );
  const daemon = await createTestAmbleDaemon({
    ambleHomeRoot: path.join(root, "daemon"),
    staticDir: path.join(root, "static"),
    cleanup: false,
    pluginsEnabled: true,
    plugins: { "home-probe": { source: "directory" as const, path: directory, enabled: true } },
  });
  onTestFinished(() => daemon.close());
  const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws`, appVersion: "0.8.0" });
  onTestFinished(() => client.close());
  await client.connect();
  const where = (await client.invokePluginRpc("home-probe", "where", {})) as {
    home?: string;
    data?: string;
  };
  expect(where.home).toBe(path.resolve(daemon.ambleHome));
  // The data directory stays a sibling of the settings directory, below the same home.
  expect(where.data).toBe(path.join(path.resolve(daemon.ambleHome), "plugin-data", "home-probe"));
});
