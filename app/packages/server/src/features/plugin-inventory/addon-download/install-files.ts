import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { PLUGIN_MANIFEST_FILENAMES } from "../../../server/plugins/manifest-names.js";
import {
  downloadVerifiedToFile,
  validateImportPath,
} from "../../agent-tools/tool-runtime/index.js";

/** Where a plugin finds its install files, inside its own plugin directory. */
export const INSTALL_FILES_DIRECTORY = "installed-files";

const MAX_FILE_BYTES = 512 * 1024 * 1024;
const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
const NAME = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/u;
const RELEASE_ASSET = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/u;

const InstallFilesSchema = z
  .array(
    z.strictObject({
      name: z.string().regex(NAME),
      platform: z.enum(["darwin", "linux", "win32"]).optional(),
      arch: z.enum(["arm64", "x64"]).optional(),
      url: z.string(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/u),
      bytes: z.number().int().min(1).max(MAX_FILE_BYTES),
    }),
  )
  .max(64);

export type InstallFile = z.infer<typeof InstallFilesSchema>[number];

export interface InstallTarget {
  platform: string;
  arch: string;
}

/**
 * The files this computer needs, from the package's `installFiles`. Every entry must be a release
 * asset of the add-on's own repository, including entries for other computers. Returns undefined
 * when the declaration is not acceptable, so the whole install fails.
 */
export function selectInstallFiles(
  declared: unknown,
  repository: string | undefined,
  target: InstallTarget,
): InstallFile[] | undefined {
  if (declared === undefined) return [];
  const parsed = InstallFilesSchema.safeParse(declared);
  if (!parsed.success || !repository) return undefined;
  const base = `${repository}/releases/download/`;
  const official = parsed.data.every(
    (file) => file.url.startsWith(base) && RELEASE_ASSET.test(file.url.slice(base.length)),
  );
  if (!official) return undefined;
  const selected = parsed.data.filter(
    (file) =>
      (file.platform ?? target.platform) === target.platform &&
      (file.arch ?? target.arch) === target.arch,
  );
  const names = new Set(selected.map((file) => file.name));
  const total = selected.reduce((sum, file) => sum + file.bytes, 0);
  if (names.size !== selected.length || total > MAX_TOTAL_BYTES) return undefined;
  try {
    for (const name of names) validateImportPath(name);
  } catch {
    return undefined;
  }
  return selected;
}

/** The raw `installFiles` value of the package's manifest; the plugin loader ignores the field. */
export async function readDeclaredInstallFiles(directory: string): Promise<unknown> {
  for (const name of PLUGIN_MANIFEST_FILENAMES) {
    let text: string;
    try {
      text = await readFile(path.join(directory, name), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    return (JSON.parse(text) as { installFiles?: unknown }).installFiles;
  }
  return undefined;
}

/** Download each file at its pinned size and SHA-256 into the plugin directory. Nothing is run. */
export async function downloadInstallFiles(input: {
  files: readonly InstallFile[];
  directory: string;
  signal: AbortSignal;
  fetcher?: typeof fetch;
}): Promise<void> {
  for (const file of input.files) {
    await downloadVerifiedToFile({
      url: file.url,
      sha256: file.sha256,
      destination: path.join(input.directory, INSTALL_FILES_DIRECTORY, file.name),
      maxBytes: file.bytes,
      expectedBytes: file.bytes,
      signal: input.signal,
      fetcher: input.fetcher,
    });
  }
}
