import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, lstat, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  readKokoroArchiveMembers,
  extractKokoroMember,
  removeKokoroTransport,
  downloadKokoroFiles,
} from "./model-transport.js";
import { isKokoroModelId, kokoroModelProfile, type KokoroModelId } from "./model-inputs.js";

export interface KokoroSource {
  schemaVersion: number;
  modelId: string;
  qualification: string;
  archiveUrl: string;
  archiveSha256: string | null;
  files: Array<{ name: string; sha256: string | null; bytes: number | null }>;
}

const MAX_MODEL_BYTES = 1024 * 1024 * 1024;
const readyModels = new Map<string, string>();

/** Each Kokoro release pins its own archive. */
const KOKORO_SOURCE_FILES: Record<KokoroModelId, string> = {
  "kokoro-en-v0_19": "./assets/model-source.json",
  "kokoro-multi-lang-v1_0": "./assets/model-source.v1_0.json",
  "kokoro-int8-en-v0_19": "./assets/model-source.int8-en-v0_19.json",
  "kokoro-int8-multi-lang-v1_0": "./assets/model-source.int8-v1_0.json",
  "kokoro-int8-multi-lang-v1_1": "./assets/model-source.int8-v1_1-zh.json",
};

// The release archives of these models are overwritten in place when exported again, so their files
// are fetched one by one from a commit of the sherpa-onnx maintainer's repository, which cannot
// change. The pinned hashes in the source files are what is checked either way.
const HUGGING_FACE = "https://huggingface.co/csukuangfj";
export const KOKORO_PINNED_FILE_BASES: Partial<Record<KokoroModelId, string>> = {
  "kokoro-multi-lang-v1_0": `${HUGGING_FACE}/kokoro-multi-lang-v1_0/resolve/8da34122463e59320677a45b8b86ff182ba07c82`,
  "kokoro-int8-multi-lang-v1_0": `${HUGGING_FACE}/kokoro-int8-multi-lang-v1_0/resolve/57adb37fc0e8d4bd430cfc1b8f8c2294945b9af2`,
  "kokoro-int8-multi-lang-v1_1": `${HUGGING_FACE}/kokoro-int8-multi-lang-v1_1/resolve/43751e81af0e17d31305a1c723e295f43175b6ef`,
};

/** The only members extracted from a release archive, in sorted order. */
function memberNames(modelId: KokoroModelId): string[] {
  const lexicon = modelId === "kokoro-int8-multi-lang-v1_1" ? ["lexicon-zh.txt"] : [];
  return ["LICENSE", ...lexicon, kokoroModelProfile(modelId).modelFile, "tokens.txt", "voices.bin"];
}

export async function readKokoroSource(
  modelId: KokoroModelId = "kokoro-en-v0_19",
): Promise<KokoroSource> {
  return JSON.parse(
    await readFile(new URL(KOKORO_SOURCE_FILES[modelId], import.meta.url), "utf8"),
  ) as KokoroSource;
}

export function assertKokoroSource(source: KokoroSource): void {
  if (
    source.schemaVersion !== 1 ||
    !isKokoroModelId(source.modelId) ||
    source.qualification !== "qualified"
  )
    throw new Error("KOKORO_MODEL_SOURCE_UNQUALIFIED");
  if (!source.archiveSha256 || !/^[a-f0-9]{64}$/u.test(source.archiveSha256))
    throw new Error("KOKORO_MODEL_SOURCE_UNQUALIFIED");
  if (
    source.files
      .map((file) => file.name)
      .sort()
      .join(",") !== memberNames(source.modelId).join(",")
  )
    throw new Error("KOKORO_MODEL_MEMBERS_INVALID");
  for (const file of source.files) {
    if (
      !file.sha256 ||
      !/^[a-f0-9]{64}$/u.test(file.sha256) ||
      !file.bytes ||
      !Number.isSafeInteger(file.bytes) ||
      file.bytes <= 0 ||
      file.bytes > MAX_MODEL_BYTES
    )
      throw new Error("KOKORO_MODEL_SOURCE_UNQUALIFIED");
  }
}

export async function assertNoLinkedModelPath(filePath: string): Promise<void> {
  const absolute = path.resolve(filePath);
  const root = path.parse(absolute).root;
  let current = root;
  for (const segment of absolute.slice(root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    try {
      if ((await lstat(current)).isSymbolicLink()) throw new Error("KOKORO_MODEL_PATH_LINKED");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

export async function sha256ModelFile(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(filePath)) hash.update(bytes);
  return hash.digest("hex");
}

async function assertModelMembers(directory: string, source: KokoroSource): Promise<void> {
  await assertNoLinkedModelPath(directory);
  for (const file of source.files) {
    const filePath = path.join(directory, file.name);
    const info = await lstat(filePath);
    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      info.size !== file.bytes ||
      (await sha256ModelFile(filePath)) !== file.sha256
    )
      throw new Error("KOKORO_MODEL_MEMBER_UNQUALIFIED");
  }
}

export async function assertCleanKokoroModel(
  directory: string,
  source?: KokoroSource,
  modelId: KokoroModelId = "kokoro-en-v0_19",
): Promise<void> {
  const approved = source ?? (await readKokoroSource(modelId));
  assertKokoroSource(approved);
  await assertModelMembers(directory, approved);
  const names = (await readdir(directory)).sort();
  const expected = [...approved.files.map((file) => file.name), "component-manifest.json"];
  if (names.join(",") !== expected.sort().join(","))
    throw new Error("KOKORO_MODEL_UNEXPECTED_MEMBER");
  const manifestPath = path.join(directory, "component-manifest.json");
  const manifestInfo = await lstat(manifestPath);
  if (!manifestInfo.isFile() || manifestInfo.isSymbolicLink())
    throw new Error("KOKORO_MODEL_MEMBER_UNQUALIFIED");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (JSON.stringify(manifest) !== JSON.stringify(approved))
    throw new Error("KOKORO_MODEL_MANIFEST_UNQUALIFIED");
}

export async function isCleanKokoroModelReady(
  directory: string,
  modelId: KokoroModelId = "kokoro-en-v0_19",
): Promise<boolean> {
  try {
    const source = await readKokoroSource(modelId);
    assertKokoroSource(source);
    await assertNoLinkedModelPath(directory);
    const names = (await readdir(directory)).sort();
    const expected = [...memberNames(modelId), "component-manifest.json"];
    if (names.join(",") !== expected.sort().join(",")) return false;
    const identities = await Promise.all(
      names.map(async (name) => {
        const info = await lstat(path.join(directory, name));
        if (!info.isFile() || info.isSymbolicLink())
          throw new Error("KOKORO_MODEL_MEMBER_UNQUALIFIED");
        return [name, info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs];
      }),
    );
    const identity = JSON.stringify([source, identities]);
    if (readyModels.get(directory) === identity) return true;
    await assertCleanKokoroModel(directory, source);
    // Avoid rehashing hundreds of MB every three-second readiness poll. Any inode,
    // size, modification/change time, membership or approved-source change invalidates it.
    if (readyModels.size >= 16) readyModels.clear();
    readyModels.set(directory, identity);
    return true;
  } catch {
    readyModels.delete(directory);
    return false;
  }
}

async function migrateLegacy(
  legacy: string,
  staging: string,
  source: KokoroSource,
): Promise<boolean> {
  try {
    await assertModelMembers(legacy, source);
  } catch {
    return false;
  }
  for (const file of source.files)
    await copyFile(path.join(legacy, file.name), path.join(staging, file.name));
  return true;
}

export async function ensureCleanKokoroModel(options: {
  modelsDir: string;
  modelId?: KokoroModelId;
  signal?: AbortSignal;
  source?: KokoroSource;
}): Promise<string> {
  const modelId = options.modelId ?? "kokoro-en-v0_19";
  const source = options.source ?? (await readKokoroSource(modelId));
  assertKokoroSource(source); // Before network or writes; unknown assets remain unavailable.
  const legacy = path.join(options.modelsDir, modelId);
  // COMPAT(lyreStorageKeys): a model prepared before the rename lives in `lyre-runtime-v1`. A clean copy
  // there is moved to the current directory (v0.2.0 reads only that one) instead of being downloaded
  // again; if the move fails it is used in place for this call. Remove after 2027-05-16.
  const destination = path.join(legacy, "amble-runtime-v1");
  const preRename = path.join(legacy, "lyre-runtime-v1");
  for (const candidate of [destination, preRename]) {
    try {
      await assertCleanKokoroModel(candidate, source);
      if (candidate === preRename) {
        try {
          await rename(preRename, destination);
          return destination;
        } catch {
          return preRename;
        }
      }
      return candidate;
    } catch {
      /* try the next spelling, then prepare afresh */
    }
  }
  await assertNoLinkedModelPath(destination);
  // Existing unknown or user-edited destinations are never replaced.
  try {
    await lstat(destination);
    throw new Error("KOKORO_MODEL_DESTINATION_EXISTS");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  options.signal?.throwIfAborted();
  const staging = path.join(legacy, `.amble-runtime-${randomUUID()}`);
  await mkdir(staging, { recursive: true });
  try {
    const migrated = await migrateLegacy(legacy, staging, source);
    // An injected source names its own archive.
    const filesBaseUrl = options.source
      ? undefined
      : KOKORO_PINNED_FILE_BASES[source.modelId as KokoroModelId];
    if (!migrated && filesBaseUrl) {
      await downloadKokoroFiles({ filesBaseUrl, source, staging, signal: options.signal });
    } else if (!migrated) {
      const archive = await readKokoroArchiveMembers({ source, staging, signal: options.signal });
      for (const file of source.files)
        await extractKokoroMember({
          archive,
          staging,
          modelId: source.modelId,
          file,
          signal: options.signal,
        });
    }
  } finally {
    await removeKokoroTransport(staging);
  }
  options.signal?.throwIfAborted();
  await assertModelMembers(staging, source);
  await writeFile(path.join(staging, "component-manifest.json"), JSON.stringify(source));
  await assertCleanKokoroModel(staging, source);
  await rename(staging, destination);
  return destination;
}
