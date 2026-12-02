import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { createPaseoApi } from "@getpaseo/client";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";

// First-party plugins declare `requirements.paseo` against the shipped runtime line (server package version).
const FIRST_PARTY_FOUNDATION_VERSION = "0.11.2";

// Release qualification can exercise the extracted ZIP; ordinary runs use source.
const pluginSource = process.env.LYRE_DESIGN_TEST_SOURCE
  ? path.resolve(process.env.LYRE_DESIGN_TEST_SOURCE)
  : fileURLToPath(new URL("../../../../../extensions/amble-design/", import.meta.url));

test(
  "Amble Design installs on a 0.1.10 host and serves its design tools",
  { timeout: 240_000 },
  async () => {
    const root = await mkdtemp(path.join(tmpdir(), "amble-design-acceptance-"));
    const workspaceDirectory = path.join(root, "workspace");
    await mkdir(workspaceDirectory);
    const host = await createTestPaseoDaemon({
      daemonVersion: "0.1.10",
      foundationVersion: FIRST_PARTY_FOUNDATION_VERSION,
      pluginsEnabled: true,
    });
    const client = new DaemonClient({
      url: `ws://127.0.0.1:${host.port}/ws`,
      appVersion: "0.1.10",
    });
    const api = createPaseoApi(client);
    try {
      await client.connect();
      const workspace = await api.workspaces.create({
        source: { kind: "directory", path: workspaceDirectory },
      });
      const selected = await workspace.refresh();
      expect(selected).not.toBeNull();
      const scope = { projectId: selected!.projectId, workspaceId: workspace.id };

      await expect(client.installDirectoryPlugin(pluginSource)).resolves.toMatchObject({
        id: "amble-design",
        status: "running",
      });
      expect((await client.listPlugins()).map((plugin) => plugin.id)).toContain("amble-design");

      const guide = await client.invokePluginRpc("amble-design", "get_design_guide", scope);
      expect(guide.guide).toContain("## Workflow");
      expect(guide.guide).toContain("prefers-reduced-motion");

      const presets = await client.invokePluginRpc("amble-design", "list_design_presets", scope);
      expect(presets.systems.map((entry: { id: string }) => entry.id)).toContain("claude");
      expect(presets.skills.length).toBeGreaterThan(0);
      expect(presets.templates.length).toBeGreaterThan(50);

      const system = await client.invokePluginRpc("amble-design", "get_design_preset", {
        ...scope,
        kind: "system",
        id: "claude",
      });
      expect(system.file).toMatchObject({ path: "DESIGN.md", mediaType: "text/markdown" });
      expect(system.preset.files).toContain("system/kit.html");
      expect(system.preset.license).toBe("Apache-2.0");

      const created = await client.invokePluginRpc("amble-design", "create_design_artifact", {
        ...scope,
        title: "Acceptance design",
        kind: "page",
        html: "<!doctype html><html><head></head><body><h1>First</h1></body></html>",
        expectedRevision: 1,
      });
      expect(created.snapshot.revision).toBe(2);
      const artifactId = created.document.artifact.id as string;
      expect(artifactId).toBe("acceptance-design");

      const updated = await client.invokePluginRpc("amble-design", "update_design_artifact", {
        ...scope,
        artifactId,
        html: "<!doctype html><html><head></head><body><h1>Second</h1></body></html>",
        expectedRevision: 2,
      });
      expect(updated.document.artifact.revision).toBe(2);
      expect(updated.document.html).toContain("Second");

      const undone = await client.invokePluginRpc("amble-design", "undo_design_edit", {
        ...scope,
        artifactId,
        expectedRevision: 3,
      });
      expect(undone.document.html).toContain("First");

      const read = await client.invokePluginRpc("amble-design", "read_design_artifact", {
        ...scope,
        artifactId,
      });
      expect(read.html).toContain("First");

      const imported = await client.invokePluginRpc("amble-design", "import_design_markup", {
        ...scope,
        markup:
          '<artifact identifier="imported" type="text/html" title="Imported page"><h1>Imported</h1></artifact>',
        artifactId: null,
        expectedRevision: 4,
      });
      expect(imported.imported).toHaveLength(1);
      expect(imported.imported[0].action).toBe("created");
      expect(imported.state.snapshot.artifacts.map((entry: { id: string }) => entry.id)).toContain(
        "imported-page",
      );

      const snapshot = await client.invokePluginRpc("amble-design", "list_design_artifacts", scope);
      expect(snapshot.artifacts).toHaveLength(2);
      expect(snapshot.canUndo).toBe(true);
    } finally {
      await api.dispose();
      await client.close();
      await host.close();
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  },
);
