import { createHash } from "node:crypto";
import {
  listExplorerMetadataEntriesSync,
  readExplorerFileBytes,
  getExplorerFileVersion,
} from "../file-explorer/service.js";
import { isPluginManifestFilename } from "./manifest-names.js";
import type { SelectedConfigurationDraft } from "@getpaseo/protocol/configuration-preflight";

/** Existing installed-plugin owner supplies this selected root; this helper never resolves a client path. */
export async function readInstalledPluginConfiguration(
  root: string,
  source: string,
  authorize: () => Promise<boolean>,
): Promise<SelectedConfigurationDraft> {
  const check = async () => {
    if (!(await authorize())) throw new Error("CONFIGURATION_PREFLIGHT_DENIED");
  };
  await check();
  const files: { path: string; content: string }[] = [];
  const versions: { path: string; revision: string }[] = [];
  let bytes = 0;
  let complete = true;
  let missingCompanions = 0;
  let directories = 0;
  const walk = async (directory: string, depth: number) => {
    await check();
    if (depth > 3 || directories++ >= 32) {
      complete = false;
      missingCompanions++;
      return;
    }
    const inventory = listExplorerMetadataEntriesSync({ root, relativePath: directory || "." });
    complete &&= inventory.complete;
    const priority = (name: string) => {
      if (isPluginManifestFilename(name)) return 0;
      if (name === "package.json") return 1;
      return 2;
    };
    for (const name of inventory.files.sort(
      (a, b) => priority(a) - priority(b) || a.localeCompare(b),
    )) {
      if (files.length >= 64) {
        complete = false;
        missingCompanions++;
        break;
      }
      const relativePath = directory ? `${directory}/${name}` : name;
      if (relativePath.length > 300 || name.startsWith(".")) {
        complete = false;
        missingCompanions++;
        continue;
      }
      try {
        await check();
        const file = await readExplorerFileBytes({ root, relativePath, maxBytes: 65_536 });
        await check();
        if (file.kind !== "text" || file.encoding !== "utf-8" || bytes + file.size > 262_144) {
          complete = false;
          missingCompanions++;
          continue;
        }
        const content = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
        files.push({ path: relativePath, content });
        versions.push({ path: relativePath, revision: file.revision });
        bytes += file.bytes.length;
      } catch {
        await check();
        complete = false;
        missingCompanions++;
      }
    }
    for (const name of inventory.directories) {
      if (["node_modules", ".git", "dist", "build"].includes(name) || name.startsWith(".")) {
        complete = false;
        missingCompanions++;
        continue;
      }
      if (files.length >= 64 || bytes >= 262_144) {
        complete = false;
        missingCompanions++;
        break;
      }
      await walk(directory ? `${directory}/${name}` : name, depth + 1);
    }
  };
  await walk("", 0);
  for (const file of versions) {
    const current = await getExplorerFileVersion({ root, relativePath: file.path });
    await check();
    if (current.status !== "ready" || current.revision !== file.revision)
      throw new Error("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
  }
  await check();
  const version = createHash("sha256")
    .update(JSON.stringify([source, files, complete, missingCompanions]))
    .digest("hex");
  return {
    kind: "plugin",
    source,
    version,
    files,
    inventoryComplete: complete && files.some((row) => isPluginManifestFilename(row.path)),
    missingCompanions: Math.min(1024, missingCompanions),
  };
}
