import path from "node:path";
import { assertPluginCompatibility } from "@getpaseo/protocol/plugin-requirements";
import { readPluginManifest } from "../manifest.js";
import { resolveEntryPaths } from "../entries.js";
import { compilePlugin } from "../compiler.js";

export interface PluginAuthorCheck {
  id: string;
  directory: string;
  entries: { client: string | null; server: string | null };
  status: "static-check-passed";
  preparation: "not-declared" | "not-executed";
  limitations: readonly string[];
}

/** Compiles in memory. Never evaluates contributions or runs preparation. */
export async function checkPluginDirectory(
  directory: string,
  version: string,
  compatibility: { productVersion?: string; capabilities?: readonly string[] } = {},
): Promise<PluginAuthorCheck> {
  const resolved = path.resolve(directory);
  const manifest = await readPluginManifest(resolved);
  assertPluginCompatibility({ ...manifest, ...compatibility, version, runtime: "daemon" });
  const entries = await resolveEntryPaths(resolved);
  await compilePlugin(entries);
  return {
    id: manifest.id,
    directory: resolved,
    entries,
    status: "static-check-passed",
    preparation: manifest.build ? "not-executed" : "not-declared",
    limitations: [
      "TypeScript typechecking remains required",
      "Dynamic registrations and assets are not evaluated",
      "Runtime behavior and provider readiness are unverified",
    ],
  };
}
