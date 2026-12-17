import path from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  craftInspect,
  craftInstall,
  craftPanelCommand,
  craftPanelEvents,
  craftRemove,
  craftStatus,
  getCraftAnythingProject,
  openCraftAnythingTarget,
  runCraftAnythingTool,
} from "./shared/actions";
import { craftSettings, type CraftSettings } from "./shared/settings";
import { readStatus, resolveCli } from "./server/cli";
import { inspectProject } from "./server/inspect";
import { installCraftAnything, removeCraftAnything } from "./server/install";
import { PanelManager } from "./server/panel";
import { dataDirectory } from "./server/paths";

export default function contribute(server: PluginServerContext) {
  const root = dataDirectory();
  const panels = new PanelManager(root);
  const settings = server.registerSettings(craftSettings);
  const current = async (): Promise<CraftSettings> => {
    const state = await settings.read();
    return state.status === "ready" ? state.values : craftSettings.schema.parse({});
  };

  async function workspaceDirectory(workspaceId: string): Promise<string> {
    const workspace = server.paseo.workspaces.ref(workspaceId);
    const directory =
      workspace.directory ?? (await workspace.refresh())?.workspaceDirectory ?? null;
    if (!directory) throw new Error("This workspace has no folder on this computer.");
    return directory;
  }

  async function runTool(
    workspaceId: string,
    tool: string,
    params: Record<string, unknown>,
    mode: "clean-room" | "deep" | "project",
    timeoutMs: number,
  ): Promise<unknown> {
    const directory = await workspaceDirectory(workspaceId);
    const project = path.join(directory, "craft-anything.cany");
    const cli = await resolveCli(root);
    if (!cli) throw new Error("Install the Craft Anything panel first.");
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const run = promisify(execFile);
    const args = [
      "--call-tool",
      tool,
      "--project",
      project,
      "--params",
      JSON.stringify(params),
    ];
    if (mode !== "project") args.push("--mode", mode);
    const { stdout } = await run(cli.path, args, {
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      env: { ...process.env, CRAFT_ANYTHING_CONFIG_DIR: path.join(root, "config") },
    });
    const parsed: unknown = JSON.parse(stdout);
    if (parsed && typeof parsed === "object" && "error" in parsed) {
      throw new Error(String((parsed as { error: unknown }).error));
    }
    return parsed;
  }

  server.handle(craftStatus, () => readStatus(root));
  server.handle(craftInstall, async () => {
    await installCraftAnything({ root });
    panels.dispose();
    return readStatus(root);
  });
  server.handle(craftRemove, async () => {
    panels.dispose();
    await removeCraftAnything(root);
    return readStatus(root);
  });

  server.handle(craftInspect, async ({ workspaceId, view }) => {
    // The directory comes from the host's own record of the workspace, never from the caller.
    const directory = await workspaceDirectory(workspaceId);
    const cli = await resolveCli(root);
    if (!cli) throw new Error("Install the Craft Anything tools first.");
    return inspectProject({ cli: cli.path, workspaceDirectory: directory, view });
  });

  server.handle(craftPanelEvents, async ({ workspaceId }, context) => {
    const directory = await workspaceDirectory(workspaceId);
    await panels.stream(workspaceId, directory, (frame) => void context.push(frame), context.signal);
  });

  server.handle(craftPanelCommand, async ({ workspaceId, event }) => {
    const directory = await workspaceDirectory(workspaceId);
    await panels.command(workspaceId, directory, event);
    return { ok: true as const };
  });

  server.handle(getCraftAnythingProject, async ({ workspaceId }) => {
    const result = await runTool(workspaceId, "core_overview_show", {}, "project", 30_000);
    return { project: "craft-anything.cany", result };
  });

  server.handle(openCraftAnythingTarget, async ({ workspaceId, path: target, mode }) => {
    const result = await runTool(
      workspaceId,
      "core_target_open",
      { path: target },
      mode,
      120_000,
    );
    return { result };
  });

  server.handle(runCraftAnythingTool, async ({ workspaceId, tool, params, mode }) => {
    const result = await runTool(workspaceId, tool, params, mode, 120_000);
    return { result };
  });

  const removeIdle = server.registerIdleTask?.({
    name: "craft-anything-panel-cleanup",
    intervalHours: 1,
    run() {
      panels.dispose();
    },
  });

  void current;
  return () => {
    panels.dispose();
    removeIdle?.();
  };
}
