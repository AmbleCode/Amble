import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pino from "pino";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DaemonConfigStore } from "../../../server/daemon-config-store.js";
import { PluginService } from "../../../server/plugins/index.js";
import { ManagedPluginSources } from "../../../server/plugins/managed-source.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { findAddonMove, type AmblePluginLookup } from "./index.js";

// The host resolves a listed plugin's update from Amble's own list; let a test pin its own commits.
const pins = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../curated-plugins/index.js", async (original) => {
  const actual = await original<typeof import("../curated-plugins/index.js")>();
  return {
    ...actual,
    getCuratedArtifact: (id: string) => pins.get(id) ?? actual.getCuratedArtifact(id),
  };
});

const roots: string[] = [];
afterEach(async () => {
  pins.clear();
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function temporary(prefix: string): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), prefix));
  roots.push(root);
  return root;
}

async function writePlugin(directory: string, id: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(
    path.join(directory, "amble-plugin.json"),
    JSON.stringify({ id, requirements: { paseo: ">=0.8.0" } }),
  );
  await writeFile(path.join(directory, "index.server.ts"), "export default () => () => {};\n");
}

/** A repository holding one commit of the plugin, standing in for its public repository. */
async function createRepository(id: string) {
  const repository = await temporary("amble-listed-plugin-");
  await writePlugin(repository, id);
  const git = (...args: string[]) => runGitCommand(args, { cwd: repository });
  await git("init", "-b", "main");
  await git("config", "user.name", "Amble Tests");
  await git("config", "user.email", "amble@example.test");
  await git("add", "-A");
  await git("commit", "-m", "initial");
  const { stdout } = await git("rev-parse", "HEAD");
  return { remote: pathToFileURL(repository).href, commit: stdout.trim() };
}

async function setup(options: { version?: string; enabled?: boolean; manifestId?: string } = {}) {
  const home = await temporary("amble-addon-move-home-");
  const installed = path.join(home, "addons", "video-editor-0.1.0-0a1b2c3d");
  await writePlugin(installed, "video-editor");
  const data = path.join(home, "plugin-data", "video-editor");
  await mkdir(data, { recursive: true });
  await writeFile(path.join(data, "project.json"), "{}");
  const repository = await createRepository(options.manifestId ?? "video-editor");
  const lookup: AmblePluginLookup = (id) =>
    id === "video-editor"
      ? {
          listingId: "amble/video-editor",
          version: options.version ?? "0.1.0",
          artifact: { kind: "git", ...repository },
        }
      : null;
  const store = new DaemonConfigStore(home, {
    mcp: { injectIntoAgents: true },
    browserTools: { enabled: false },
    providers: {},
    metadataGeneration: { providers: [] },
    autoArchiveAfterMerge: false,
    enableTerminalAgentHooks: false,
    appendSystemPrompt: "",
    pluginsEnabled: true,
    plugins: {
      "video-editor": {
        source: "directory",
        path: installed,
        enabled: options.enabled ?? false,
      },
    },
  });
  const service = new PluginService(pino({ level: "silent" }), store, "0.11.2", {
    home,
    settingsDirectory: path.join(home, "plugin-data"),
    managedSources: new ManagedPluginSources(home),
    amblePlugins: lookup,
  });
  return { home, installed, data, repository, lookup, store, service };
}

describe("moving an add-on download to the listed plugin", () => {
  test("offers the move as an update and changes nothing until it is applied", async () => {
    const { service, store, installed, repository } = await setup();

    const [preview] = await service.previewUpdates({ pluginId: "video-editor" });

    expect(preview).toMatchObject({
      outcome: "update",
      current: { identity: { kind: "directory" }, currentRevision: "0.1.0" },
      target: { kind: "git", commit: repository.commit },
    });
    expect(store.get().plugins?.["video-editor"]?.path).toBe(installed);
    await expect(service.applyTrustedUpdates()).resolves.toEqual([]);
  });

  test("applying it keeps the plugin's data and off switch, and removes the download", async () => {
    const { service, store, installed, data, home, repository } = await setup();
    const [preview] = await service.previewUpdates({ pluginId: "video-editor" });

    const [result] = await service.applyUpdates([preview!.proposal!]);

    expect(result).toMatchObject({ outcome: "updated" });
    const entry = store.get().plugins?.["video-editor"];
    expect(entry?.enabled).toBe(false);
    // The desktop app serves a plugin's own interface from the folder saved here.
    const saved = JSON.parse(await readFile(path.join(home, "config.json"), "utf8"));
    expect(saved.plugins["video-editor"].path).toBe(entry?.path);
    expect(entry?.path.startsWith(path.join(home, "plugins", "video-editor"))).toBe(true);
    expect(existsSync(installed)).toBe(false);
    expect(existsSync(path.join(data, "project.json"))).toBe(true);
    await expect(
      new ManagedPluginSources(home).describe("video-editor", entry!.path),
    ).resolves.toMatchObject({
      currentRevision: repository.commit,
      identity: { kind: "git", registry: { id: "amble/video-editor" } },
    });
  }, 60_000);

  test("installing the listing over the download moves it instead of refusing", async () => {
    const { service, store, installed } = await setup();

    const plugin = await service.installSource({ source: "amble/video-editor" });

    expect(plugin.id).toBe("video-editor");
    expect(store.get().plugins?.["video-editor"]?.path).not.toBe(installed);
  }, 60_000);

  test("keeps the download when the repository holds another plugin", async () => {
    const { service, store, installed } = await setup({ manifestId: "something-else" });
    const [preview] = await service.previewUpdates({ pluginId: "video-editor" });

    const [result] = await service.applyUpdates([preview!.proposal!]);

    expect(result?.outcome).toBe("error");
    expect(store.get().plugins?.["video-editor"]?.path).toBe(installed);
    expect(existsSync(installed)).toBe(true);
  }, 60_000);

  test("never offers an older listing", async () => {
    const { service } = await setup({ version: "0.0.9" });

    const [preview] = await service.previewUpdates({ pluginId: "video-editor" });

    expect(preview?.outcome).toBe("local");
  });

  test("leaves a folder the add-on installer did not make alone", async () => {
    const { home, lookup } = await setup();
    const sourcePath = path.join(home, "my-video-editor");

    expect(findAddonMove({ pluginId: "video-editor", sourcePath, home, lookup })).toBeNull();
  });
});

describe("moving a listed plugin to a newer pinned commit", () => {
  test("the Plugins list updates the installed copy and keeps its data", async () => {
    const home = await temporary("amble-pin-move-home-");
    const repository = await createRepository("amble-design");
    let pinned = repository.commit;
    const pin = () => ({ kind: "git", remote: repository.remote, commit: pinned });
    pins.set("amble/amble-design", pin());
    const lookup: AmblePluginLookup = (id) =>
      id === "amble-design"
        ? {
            listingId: "amble/amble-design",
            version: "0.2.5",
            artifact: { kind: "git", remote: repository.remote, commit: pinned },
          }
        : null;
    const store = new DaemonConfigStore(home, {
      mcp: { injectIntoAgents: true },
      browserTools: { enabled: false },
      providers: {},
      metadataGeneration: { providers: [] },
      autoArchiveAfterMerge: false,
      enableTerminalAgentHooks: false,
      appendSystemPrompt: "",
      pluginsEnabled: true,
      plugins: {},
    });
    const service = new PluginService(pino({ level: "silent" }), store, "0.11.2", {
      home,
      settingsDirectory: path.join(home, "plugin-data"),
      managedSources: new ManagedPluginSources(home),
      amblePlugins: lookup,
    });
    await service.installSource({ source: "amble/amble-design" });
    // The service is not started here, so keep the plugin off; the update must keep that choice.
    await service.disablePlugin("amble-design");
    const data = path.join(home, "plugin-data", "amble-design");
    await mkdir(data, { recursive: true });
    await writeFile(path.join(data, "project.json"), "{}");
    const first = store.get().plugins?.["amble-design"]?.path;

    // A later reviewed commit becomes the pin.
    const directory = fileURLToPath(repository.remote);
    await writeFile(path.join(directory, "built.txt"), "generated\n");
    const git = (...args: string[]) => runGitCommand(args, { cwd: directory });
    await git("add", "-A");
    await git("commit", "-m", "second");
    pinned = (await git("rev-parse", "HEAD")).stdout.trim();
    pins.set("amble/amble-design", pin());

    const [preview] = await service.previewUpdates({ pluginId: "amble-design" });
    expect(preview).toMatchObject({ outcome: "update", target: { kind: "git", commit: pinned } });
    const [result] = await service.applyUpdates([preview!.proposal!]);

    expect(result?.outcome, JSON.stringify(result)).toBe("updated");
    const entry = store.get().plugins?.["amble-design"];
    expect(entry?.path).not.toBe(first);
    expect(entry?.enabled).toBe(false);
    expect(existsSync(path.join(data, "project.json"))).toBe(true);
    await expect(
      new ManagedPluginSources(home).describe("amble-design", entry!.path),
    ).resolves.toMatchObject({ currentRevision: pinned });
  }, 90_000);
});
