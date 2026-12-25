// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { resolveDaemonVersion } from "../daemon-version.js";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";

test("an install preview names the plugin and its commit without installing it", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-install-preview-"));
  const repository = path.join(root, "repository");
  try {
    await mkdir(repository);
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=Amble Tests", "-c", "user.email=amble@example.test", ...args],
        { cwd: repository, encoding: "utf8" },
      ).trim();
    git("init", "-q", "-b", "main");
    const id = "install-preview-test";
    await writeFile(
      path.join(repository, "paseo-plugin.json"),
      JSON.stringify({
        id,
        name: "Install preview",
        description: "Shown before it is trusted",
        requirements: { paseo: `>=${resolveDaemonVersion(import.meta.url)}` },
      }),
    );
    await writeFile(
      path.join(repository, "index.server.ts"),
      "export default function contribute() { return () => {}; }",
    );
    git("add", ".");
    git("commit", "-qm", "Initial plugin");
    const commit = git("rev-parse", "HEAD");
    const daemon = await createTestPaseoDaemon({
      mcpEnabled: false,
      pluginsEnabled: true,
      paseoHomeRoot: path.join(root, "daemon"),
    });
    const client = new DaemonClient({ url: `ws://127.0.0.1:${daemon.port}/ws` });
    try {
      await client.connect();
      const source = pathToFileURL(repository).href;
      const preview = await client.previewPluginInstall({ source });
      expect(preview).toMatchObject({
        id,
        name: "Install preview",
        description: "Shown before it is trusted",
        kind: "git",
        pin: commit,
        build: [],
        alreadyConfigured: false,
      });
      expect((await client.listPlugins()).some((plugin) => plugin.id === id)).toBe(false);

      const installed = await client.installPluginSource({ source, ref: preview.pin });
      expect(installed.id).toBe(id);
      expect(await client.previewPluginInstall({ source })).toMatchObject({
        alreadyConfigured: true,
      });
    } finally {
      await client.close();
      await daemon.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);
