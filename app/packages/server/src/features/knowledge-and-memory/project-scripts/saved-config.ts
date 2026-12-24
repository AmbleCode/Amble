import {
  readAmbleConfigOrLastKnown,
  type ReadAmbleConfigResult,
} from "../../../utils/amble-config-file.js";
import { discoverProjectScripts } from "./discovery.js";
import { selectDefaultProjectScripts } from "./selection.js";

/**
 * Adds the discovered default scripts under a project's saved config; saved scripts win. A
 * failed read passes through. Used with the live read for execution and with the last-known
 * read for script status display.
 */
export function withDiscoveredScripts(
  repoRoot: string,
  saved: ReadAmbleConfigResult,
): ReadAmbleConfigResult {
  if (!saved.ok) return saved;
  const config = saved.config;
  const allowPreview = !Object.values(config?.scripts ?? {}).some(
    (entry) => entry.type === "service",
  );
  const discovered = selectDefaultProjectScripts(
    discoverProjectScripts(repoRoot, { allowPreview }),
  );
  if (Object.keys(discovered).length === 0) return saved;
  return { ok: true, config: { ...config, scripts: { ...discovered, ...config?.scripts } } };
}

/** For display callers (script status): a slow filesystem answers the last config read. */
export async function readLastKnownWorkspaceScriptConfig(
  repoRoot: string,
): Promise<ReadAmbleConfigResult> {
  return withDiscoveredScripts(repoRoot, await readAmbleConfigOrLastKnown(repoRoot));
}
