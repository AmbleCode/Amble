import path from "node:path";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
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
import { craftSettings } from "./shared/settings";
import { readStatus, resolveCli } from "./server/cli";
import { inspectProject } from "./server/inspect";
import { installCraftAnything, removeCraftAnything } from "./server/install";
import { PanelManager } from "./server/panel";
import { dataDirectory } from "./server/paths";

async function workspaceDirectory(
  paseo: PluginHandlerContext["paseo"],
  workspaceId: string,
): Promise<string> {
  const workspace = paseo.workspaces.ref(workspaceId);
  const directory =
    workspace.directory ?? (await workspace.refresh())?.workspaceDirectory ?? null;
  if (!directory) throw new Error("This workspace has no folder on this computer.");
  return directory;
}

export default function contribute(server: PluginServerContext) {
  const root = dataDirectory();
  const panels = new PanelManager(root);
  server.registerSettings(craftSettings);

  async function runTool(
    paseo: PluginHandlerContext["paseo"],
    workspaceId: string,
    tool: string,
    params: Record<string, unknown>,
    mode: "clean-room" | "deep" | "project",
    timeoutMs: number,
  ): Promise<unknown> {
    const directory = await workspaceDirectory(paseo, workspaceId);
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

  server.handle(craftInspect, async ({ workspaceId, view }, { paseo }) => {
    // The directory comes from the host's own record of the workspace, never from the caller.
    const directory = await workspaceDirectory(paseo, workspaceId);
    const cli = await resolveCli(root);
    if (!cli) throw new Error("Install the Craft Anything tools first.");
    return inspectProject({ cli: cli.path, workspaceDirectory: directory, view });
  });

  server.handle(craftPanelEvents, async ({ workspaceId }, { paseo, push, signal }) => {
    const directory = await workspaceDirectory(paseo, workspaceId);
    await panels.stream(workspaceId, directory, (frame) => void push(frame), signal);
  });

  server.handle(craftPanelCommand, async ({ workspaceId, event }, { paseo }) => {
    const directory = await workspaceDirectory(paseo, workspaceId);
    await panels.command(workspaceId, directory, event);
    return { ok: true as const };
  });

  server.handle(getCraftAnythingProject, async ({ workspaceId }, { paseo }) => {
    const result = await runTool(paseo, workspaceId, "core_overview_show", {}, "project", 30_000);
    return { project: "craft-anything.cany", result };
  });

  server.handle(openCraftAnythingTarget, async ({ workspaceId, path: target, mode }, { paseo }) => {
    const result = await runTool(
      paseo,
      workspaceId,
      "core_target_open",
      { path: target },
      mode,
      120_000,
    );
    return { result };
  });

  server.handle(runCraftAnythingTool, async ({ workspaceId, tool, params, mode }, { paseo }) => {
    const result = await runTool(paseo, workspaceId, tool, params, mode, 120_000);
    return { result };
  });

  return () => {
    panels.dispose();
  };
}
