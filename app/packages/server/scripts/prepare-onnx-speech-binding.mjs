import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { copyFile, lstat, mkdir, readFile, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const defaultRuntime = path.join(
  serverRoot,
  "src/server/speech/providers/local/sherpa/native-runtime",
);

async function removeOwnedOnnxStaging(staging, parent, assertUnlinked) {
  try {
    await lstat(staging);
    assertUnlinked(staging);
    if (path.dirname(staging) !== parent || !path.basename(staging).startsWith(".prepare-onnx-"))
      throw new Error("ONNX_BINDING_CLEANUP_PATH_INVALID");
    await rm(staging, { recursive: true, force: true });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

// Proposed new local preparation owner. Existing integrity.cjs is not changed.
export async function prepareOfficialOnnxSpeechBinding({
  target,
  sourceDirectory,
  packageDirectory,
  runtimeDirectory = defaultRuntime,
  copyNativeFile = copyFile,
}) {
  const require = createRequire(import.meta.url);
  const { assertTarget, assertUnlinked, verifyOfficialOnnxBinding } = require(
    path.join(runtimeDirectory, "integrity.cjs"),
  );
  const descriptor = JSON.parse(await readFile(path.join(runtimeDirectory, "source.json"), "utf8"));
  const record = assertTarget(target, descriptor); // Pending fails before source/destination access.
  if (!["darwin-arm64", "darwin-x64"].includes(target))
    throw new Error("ONNX_PREPARATION_TARGET_INVALID");
  const arch = target.slice("darwin-".length);
  const relative = `bin/napi-v6/darwin/${arch}`;
  const required = [
    "libonnxruntime.1.31.1.dylib",
    "libonnxruntime.1.dylib",
    "onnxruntime_binding.node",
  ].sort();
  if (
    !Array.isArray(record.onnxFiles) ||
    record.onnxFiles.length !== 3 ||
    record.onnxFiles
      .map((file) => file.name)
      .sort()
      .join(",") !== required.map((name) => `${relative}/${name}`).join(",")
  )
    throw new Error("ONNX_BINDING_DESCRIPTOR_INCOMPLETE");
  const source = path.resolve(sourceDirectory);
  verifyOfficialOnnxBinding(target, descriptor, () => source);
  const sourceLeaf = path.join(source, relative);
  assertUnlinked(sourceLeaf);
  async function verifyLeaf(directory) {
    assertUnlinked(directory);
    if ((await readdir(directory)).sort().join(",") !== required.join(","))
      throw new Error("ONNX_BINDING_INVENTORY_MISMATCH");
    for (const file of record.onnxFiles) {
      const absolute = path.join(directory, path.basename(file.name));
      assertUnlinked(absolute);
      const info = await lstat(absolute);
      if (
        !info.isFile() ||
        info.size !== file.bytes ||
        createHash("sha256")
          .update(await readFile(absolute))
          .digest("hex") !== file.sha256
      )
        throw new Error("ONNX_BINDING_HASH_MISMATCH");
    }
  }
  await verifyLeaf(sourceLeaf);
  const destinationPackage = path.resolve(packageDirectory);
  const manifest = path.join(destinationPackage, "package.json");
  assertUnlinked(manifest);
  const metadata = JSON.parse(await readFile(manifest, "utf8"));
  if (metadata.name !== "onnxruntime-node" || metadata.version !== "1.31.1")
    throw new Error("ONNX_BINDING_VERSION_UNQUALIFIED");
  const parent = path.join(destinationPackage, "bin/napi-v6/darwin");
  const destination = path.join(parent, arch);
  try {
    await lstat(destination);
    throw new Error("ONNX_BINDING_DESTINATION_EXISTS");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  // Check every existing parent before creation; never follow an existing link.
  let current = destinationPackage;
  for (const segment of ["bin", "napi-v6", "darwin"]) {
    current = path.join(current, segment);
    try {
      assertUnlinked(current);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  await mkdir(parent, { recursive: true });
  assertUnlinked(parent);
  const staging = path.join(parent, `.prepare-onnx-${randomUUID()}`);
  await mkdir(staging);
  try {
    for (const name of required)
      await copyNativeFile(path.join(sourceLeaf, name), path.join(staging, name));
    await verifyLeaf(staging);
    // Recheck the absence immediately before committing the two-file directory.
    try {
      await lstat(destination);
      throw new Error("ONNX_BINDING_DESTINATION_EXISTS");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    assertUnlinked(parent);
    await rename(staging, destination);
    await verifyLeaf(destination);
    verifyOfficialOnnxBinding(target, descriptor, () => destinationPackage);
    return destination;
  } finally {
    await removeOwnedOnnxStaging(staging, parent, assertUnlinked);
  }
}
