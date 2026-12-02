const { createHash } = require("node:crypto");
const { lstatSync, readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

function assertUnlinked(target) {
  const absolute = path.resolve(target);
  const root = path.parse(absolute).root;
  let current = root;
  for (const segment of absolute.slice(root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    if (lstatSync(current).isSymbolicLink()) throw new Error("NATIVE_SPEECH_PATH_LINKED");
  }
}

function assertNativeFile(file, names) {
  if (
    typeof file.name !== "string" ||
    !/^[a-zA-Z0-9_.-]+$/.test(file.name) ||
    file.name === "." ||
    file.name === ".." ||
    names.has(file.name) ||
    !/^[a-f0-9]{64}$/.test(file.sha256) ||
    !Number.isSafeInteger(file.bytes) ||
    file.bytes <= 0
  )
    throw new Error("NATIVE_SPEECH_DESCRIPTOR_INVALID");
}

function assertTarget(target, descriptor) {
  const record = descriptor?.targets?.[target];
  if (
    descriptor?.schemaVersion !== 1 ||
    descriptor.sherpaVersion !== "2.0.3" ||
    record?.qualification !== "qualified" ||
    !Array.isArray(record.files) ||
    record.files.length === 0
  )
    throw new Error("NATIVE_SPEECH_PAYLOAD_UNQUALIFIED");
  const names = new Set();
  for (const file of record.files) {
    assertNativeFile(file, names);
    names.add(file.name);
  }
  if (
    !names.has("sherpa-onnx.node") ||
    ![...names].some((name) => /^((lib)?sherpa-onnx-c-api)/.test(name))
  )
    throw new Error("NATIVE_SPEECH_DESCRIPTOR_INCOMPLETE");
  return record;
}

function verifyNativeSpeechPayload(root, target, descriptor) {
  const record = assertTarget(target, descriptor);
  assertUnlinked(root);
  const names = readdirSync(root).sort();
  if (
    names.join(",") !==
    record.files
      .map((file) => file.name)
      .sort()
      .join(",")
  )
    throw new Error("NATIVE_SPEECH_PAYLOAD_INVENTORY_MISMATCH");
  for (const file of record.files) {
    const absolute = path.join(root, file.name);
    const info = lstatSync(absolute);
    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      info.size !== file.bytes ||
      createHash("sha256").update(readFileSync(absolute)).digest("hex") !== file.sha256
    )
      throw new Error("NATIVE_SPEECH_PAYLOAD_HASH_MISMATCH");
  }
  return root;
}

function verifyOfficialOnnxBinding(target, descriptor, resolvePackage) {
  const record = assertTarget(target, descriptor);
  if (!Array.isArray(record.onnxFiles) || record.onnxFiles.length === 0)
    throw new Error("ONNX_BINDING_UNQUALIFIED");
  const require = createRequire(__filename);
  const root = resolvePackage
    ? resolvePackage()
    : path.resolve(path.dirname(require.resolve("onnxruntime-node")), "..");
  const manifestPath = path.join(root, "package.json");
  assertUnlinked(manifestPath);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (manifest.name !== "onnxruntime-node" || manifest.version !== "1.31.1")
    throw new Error("ONNX_BINDING_VERSION_UNQUALIFIED");
  const names = new Set();
  for (const file of record.onnxFiles) {
    if (
      typeof file.name !== "string" ||
      !/^[a-zA-Z0-9_./-]+$/.test(file.name) ||
      file.name.split("/").some((part) => !part || part === "." || part === "..") ||
      names.has(file.name) ||
      !/^[a-f0-9]{64}$/.test(file.sha256) ||
      !Number.isSafeInteger(file.bytes) ||
      file.bytes <= 0
    )
      throw new Error("ONNX_BINDING_DESCRIPTOR_INVALID");
    names.add(file.name);
    const absolute = path.join(root, file.name);
    assertUnlinked(absolute);
    const info = lstatSync(absolute);
    if (
      !info.isFile() ||
      info.size !== file.bytes ||
      createHash("sha256").update(readFileSync(absolute)).digest("hex") !== file.sha256
    )
      throw new Error("ONNX_BINDING_HASH_MISMATCH");
  }
  if (!record.onnxFiles.some((file) => file.name.endsWith("onnxruntime_binding.node")))
    throw new Error("ONNX_BINDING_DESCRIPTOR_INCOMPLETE");
  return root;
}

module.exports = {
  assertTarget,
  assertUnlinked,
  verifyNativeSpeechPayload,
  verifyOfficialOnnxBinding,
};
