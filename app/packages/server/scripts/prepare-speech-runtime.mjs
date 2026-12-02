import { createRequire } from "node:module";
import { copyFile, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { acquireSpeechFiles } from "./acquire-speech-runtime.mjs";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtimeRoot = path.join(
  serverRoot,
  "src/server/speech/providers/local/sherpa/native-runtime",
);
const require = createRequire(import.meta.url);
const { assertTarget, assertUnlinked, verifyNativeSpeechPayload } = require(
  path.join(runtimeRoot, "integrity.cjs"),
);

function option(argv, key) {
  const index = argv.indexOf(key);
  if (index < 0 || !argv[index + 1]) throw new Error(`NATIVE_SPEECH_ARGUMENT_REQUIRED:${key}`);
  return argv[index + 1];
}

async function removeOwnedDirectory(directory, parent, prefix) {
  try {
    await lstat(directory);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  assertUnlinked(directory);
  const resolved = await realpath(directory);
  const resolvedParent = await realpath(parent);
  if (path.dirname(resolved) !== resolvedParent || !path.basename(resolved).startsWith(prefix))
    throw new Error("NATIVE_SPEECH_CLEANUP_PATH_INVALID");
  await rm(resolved, { recursive: true, force: true });
}

export async function prepareSpeechRuntime({
  target,
  sourceDirectory,
  runtimeDirectory = runtimeRoot,
  copyNativeFile = copyFile,
}) {
  const descriptor = JSON.parse(await readFile(path.join(runtimeDirectory, "source.json"), "utf8"));
  const record = assertTarget(target, descriptor); // No pending or empty-file admission.
  const source = path.resolve(sourceDirectory);
  verifyNativeSpeechPayload(source, target, descriptor);
  const parent = path.join(runtimeDirectory, "assets");
  assertUnlinked(runtimeDirectory);
  try {
    assertUnlinked(parent);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const destination = path.join(parent, target);
  try {
    await lstat(destination);
    throw new Error("NATIVE_SPEECH_DESTINATION_EXISTS");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(parent, { recursive: true });
  assertUnlinked(parent);
  // The integrity validator rejects links in the source. Ensure the created parent is real too.
  const parentInfo = await lstat(parent);
  if (!parentInfo.isDirectory() || parentInfo.isSymbolicLink())
    throw new Error("NATIVE_SPEECH_PATH_LINKED");
  const staging = path.join(parent, `.prepare-${randomUUID()}`);
  await mkdir(staging);
  try {
    for (const file of record.files)
      await copyNativeFile(path.join(source, file.name), path.join(staging, file.name));
    verifyNativeSpeechPayload(staging, target, descriptor);
    await rename(staging, destination);
  } finally {
    await removeOwnedDirectory(staging, parent, ".prepare-");
  }
  return destination;
}

export async function downloadAndPrepareSpeechRuntime(
  target,
  { runtimeDirectory = runtimeRoot, acquire = acquireSpeechFiles } = {},
) {
  const descriptor = JSON.parse(await readFile(path.join(runtimeDirectory, "source.json"), "utf8"));
  assertTarget(target, descriptor);
  const destination = path.join(runtimeDirectory, "assets", target);
  try {
    await lstat(destination);
    return verifyNativeSpeechPayload(destination, target, descriptor); // Reuse only exact valid bytes.
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const temporaryParent = await realpath(os.tmpdir());
  const temporary = await mkdtemp(path.join(temporaryParent, "amble-speech-acquire-"));
  try {
    const workDirectory = path.join(temporary, "archives");
    const sourceDirectory = path.join(temporary, "selected");
    await mkdir(workDirectory);
    await mkdir(sourceDirectory);
    await acquire({ target, descriptor, workDirectory, destination: sourceDirectory });
    return await prepareSpeechRuntime({ target, sourceDirectory, runtimeDirectory });
  } finally {
    // Delete only the ordinary directory allocated by this invocation under the verified temp parent.
    await removeOwnedDirectory(temporary, temporaryParent, "amble-speech-acquire-");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const target = option(args, "--target");
  if (args.includes("--download")) await downloadAndPrepareSpeechRuntime(target);
  else await prepareSpeechRuntime({ target, sourceDirectory: option(args, "--source") });
}
