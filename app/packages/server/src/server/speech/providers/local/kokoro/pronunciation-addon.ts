import { createHash } from "node:crypto";
import { lstat, open, readFile } from "node:fs/promises";
import path from "node:path";
import type { EspeakAddonFiles } from "./espeak-frontend.js";

// The optional pronunciation add-on (ADR-0177) lives beside the speech models at
// `<modelsDir>/pronunciation/espeak-ng/`. Its `manifest.json` lists every file with a SHA-256 and
// size; nothing is run unless the whole directory matches, so a replaced or extra-looking file
// denies use instead of being executed.
export const PRONUNCIATION_ADDON_PARTS = ["pronunciation", "espeak-ng"] as const;

const SHA256 = /^[a-f0-9]{64}$/u;
const MAX_FILES = 5_000;

interface ManifestFile {
  path: string;
  sha256: string;
  bytes: number;
}

interface Manifest {
  schemaVersion: 1;
  platform: string;
  license: "GPL-3.0-or-later";
  executable: string;
  dataDir: string;
  files: ManifestFile[];
}

export type PronunciationAddonState =
  | { status: "absent" }
  | { status: "invalid"; reason: string }
  | { status: "ready"; files: EspeakAddonFiles };

export function pronunciationAddonDir(modelsDir: string): string {
  return path.join(modelsDir, ...PRONUNCIATION_ADDON_PARTS);
}

function safeRelative(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !path.isAbsolute(value) &&
    !value.split(/[\\/]/u).some((part) => part === ".." || part === "" || part === ".")
  );
}

function validEntry(file: Partial<ManifestFile> | undefined): boolean {
  return (
    safeRelative(file?.path) &&
    typeof file?.sha256 === "string" &&
    SHA256.test(file.sha256) &&
    Number.isSafeInteger(file.bytes) &&
    (file.bytes as number) >= 0
  );
}

function fileListProblem(files: unknown, executable: string, dataDir: string): string | null {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES)
    return "file list invalid";
  if (!(files as Partial<ManifestFile>[]).every(validEntry)) return "file entry invalid";
  const listed = new Set((files as ManifestFile[]).map((file) => file.path));
  if (!listed.has(executable)) return "executable is not in the file list";
  const dataPrefix = dataDir === "." ? "espeak-ng-data/" : `${dataDir}/espeak-ng-data/`;
  if (![...listed].some((file) => file.replace(/\\/gu, "/").startsWith(dataPrefix)))
    return "language data is not in the file list";
  return null;
}

function parseManifest(text: string, platform: string): Manifest | string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return "manifest is not JSON";
  }
  const manifest = value as Partial<Manifest> | null;
  if (!manifest || manifest.schemaVersion !== 1) return "unsupported manifest version";
  if (manifest.platform !== platform) return "built for another platform";
  if (manifest.license !== "GPL-3.0-or-later") return "licence record missing";
  // `dataDir` is the folder that holds `espeak-ng-data`; "." is the package root.
  if (
    !safeRelative(manifest.executable) ||
    (manifest.dataDir !== "." && !safeRelative(manifest.dataDir))
  )
    return "unsafe executable or data path";
  const problem = fileListProblem(manifest.files, manifest.executable, manifest.dataDir);
  if (problem) return problem;
  return manifest as Manifest;
}

async function verifyFile(root: string, file: ManifestFile): Promise<string | null> {
  const full = path.join(root, ...file.path.split(/[\\/]/u));
  const info = await lstat(full).catch(() => null);
  if (!info?.isFile() || info.isSymbolicLink())
    return `${file.path} is missing or not an ordinary file`;
  if (info.size !== file.bytes) return `${file.path} has an unexpected size`;
  const handle = await open(full, "r");
  try {
    const hash = createHash("sha256");
    for await (const chunk of handle.createReadStream()) hash.update(chunk as Buffer);
    return hash.digest("hex") === file.sha256 ? null : `${file.path} does not match its checksum`;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

/** Checks the installed add-on against its manifest. Never throws for a bad or missing install. */
export function resolvePronunciationAddon(
  modelsDir: string,
  platform: string = currentPlatform(),
): Promise<PronunciationAddonState> {
  return verifyPronunciationAddonDir(pronunciationAddonDir(modelsDir), platform);
}

export function currentPlatform(): string {
  return `${process.platform}-${process.arch}`;
}

/** Verifies any directory laid out as the add-on, used before an install replaces the old one. */
export async function verifyPronunciationAddonDir(
  root: string,
  platform: string = currentPlatform(),
): Promise<PronunciationAddonState> {
  const rootInfo = await lstat(root).catch(() => null);
  if (!rootInfo) return { status: "absent" };
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink())
    return { status: "invalid", reason: "add-on directory is not ordinary" };
  const text = await readFile(path.join(root, "manifest.json"), "utf8").catch(() => null);
  if (text === null) return { status: "invalid", reason: "manifest is missing" };
  const manifest = parseManifest(text, platform);
  if (typeof manifest === "string") return { status: "invalid", reason: manifest };
  for (const file of manifest.files) {
    const problem = await verifyFile(root, file).catch(() => `${file.path} could not be read`);
    if (problem) return { status: "invalid", reason: problem };
  }
  return {
    status: "ready",
    files: {
      executable: path.join(root, ...manifest.executable.split(/[\\/]/u)),
      dataDir: path.join(root, ...manifest.dataDir.split(/[\\/]/u)),
    },
  };
}
