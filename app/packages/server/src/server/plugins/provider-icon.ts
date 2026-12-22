// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { findSvgIconProblem } from "@getpaseo/plugin";

export async function readPluginProviderIcon(
  pluginDirectory: string,
  iconPath: string,
): Promise<string> {
  const resolvedDirectory = await realpath(path.resolve(pluginDirectory));
  const requestedIcon = path.resolve(resolvedDirectory, iconPath);
  assertInsidePluginDirectory(resolvedDirectory, requestedIcon, iconPath);
  const resolvedIcon = await realpath(requestedIcon).catch(() => null);
  if (!resolvedIcon) {
    throw iconError(iconPath, "file does not exist or is not a regular file");
  }
  assertInsidePluginDirectory(resolvedDirectory, resolvedIcon, iconPath);

  const iconStat = await stat(resolvedIcon);
  if (!iconStat.isFile()) {
    throw iconError(iconPath, "file does not exist or is not a regular file");
  }

  const svg = await readFile(resolvedIcon, "utf8");
  const problem = findSvgIconProblem(svg);
  if (problem) throw iconError(iconPath, problem);
  return svg;
}

const MAX_LIST_ICON_BYTES = 256 * 1024;

/**
 * A manifest's PNG as a data URI, which every client can draw. A missing, oversized or escaping
 * file gives no icon rather than failing the plugin list.
 */
export async function readPluginListIcon(
  pluginDirectory: string,
  iconPath: string | undefined,
): Promise<string | undefined> {
  if (!iconPath) return undefined;
  try {
    const directory = await realpath(path.resolve(pluginDirectory));
    const icon = await realpath(path.resolve(directory, iconPath));
    assertInsidePluginDirectory(directory, icon, iconPath);
    const info = await stat(icon);
    if (!info.isFile() || info.size > MAX_LIST_ICON_BYTES) return undefined;
    return `data:image/png;base64,${(await readFile(icon)).toString("base64")}`;
  } catch {
    return undefined;
  }
}

function assertInsidePluginDirectory(
  resolvedDirectory: string,
  resolvedIcon: string,
  iconPath: string,
): void {
  const relative = path.relative(resolvedDirectory, resolvedIcon);
  const escapesDirectory =
    relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  if (escapesDirectory) throw iconError(iconPath, "path leaves the plugin directory");
}

function iconError(iconPath: string, reason: string): Error {
  return new Error(`Invalid plugin provider icon "${iconPath}": ${reason}`);
}
