import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { prepareOfficialOnnxSpeechBinding } from "./prepare-onnx-speech-binding.mjs";
const canonicalParent = await realpath(process.env.AMBLE_SPEECH_CONTROL_OUTPUT ?? os.tmpdir());
const owned = await realpath(
  await mkdtemp(path.join(canonicalParent, "amble-onnx-prepare-control-")),
);
after(async () => {
  assert.equal(path.dirname(owned), canonicalParent);
  assert(path.basename(owned).startsWith("amble-onnx-prepare-control-"));
  assert.equal(await realpath(owned), owned);
  await rm(owned, { recursive: true, force: false });
});
const integrity =
  process.env.AMBLE_SPEECH_PROPOSAL_INTEGRITY ??
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../src/server/speech/providers/local/sherpa/native-runtime/integrity.cjs",
  );
let sequence = 0;
async function fixture() {
  const root = path.join(owned, String(++sequence));
  await mkdir(root, { recursive: true });
  const runtimeDirectory = path.join(root, "runtime");
  await mkdir(runtimeDirectory);
  await copyFile(integrity, path.join(runtimeDirectory, "integrity.cjs"));
  const sourceDirectory = path.join(root, "source");
  const packageDirectory = path.join(root, "destination");
  await mkdir(path.join(sourceDirectory, "bin/napi-v6/darwin/arm64"), { recursive: true });
  await mkdir(packageDirectory);
  const manifest = JSON.stringify({ name: "onnxruntime-node", version: "1.31.1" });
  for (const directory of [sourceDirectory, packageDirectory])
    await writeFile(path.join(directory, "package.json"), manifest);
  const names = [
    "libonnxruntime.1.31.1.dylib",
    "libonnxruntime.1.dylib",
    "onnxruntime_binding.node",
  ];
  const onnxFiles = [];
  for (const name of names) {
    const bytes = Buffer.from("synthetic-control-test:" + name);
    await writeFile(path.join(sourceDirectory, "bin/napi-v6/darwin/arm64", name), bytes);
    onnxFiles.push({
      name: "bin/napi-v6/darwin/arm64/" + name,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  const descriptor = {
    schemaVersion: 1,
    sherpaVersion: "2.0.3",
    targets: {
      "darwin-arm64": {
        qualification: "qualified",
        files: [
          { name: "sherpa-onnx.node", bytes: 1, sha256: "0".repeat(64) },
          { name: "libsherpa-onnx-c-api.dylib", bytes: 1, sha256: "0".repeat(64) },
        ],
        onnxFiles,
      },
    },
  };
  async function save() {
    await writeFile(path.join(runtimeDirectory, "source.json"), JSON.stringify(descriptor));
  }
  await save();
  return {
    root,
    runtimeDirectory,
    sourceDirectory,
    packageDirectory,
    target: "darwin-arm64",
    descriptor,
    save,
  };
}
async function retainedSibling(f) {
  const sibling = path.join(f.packageDirectory, "bin/napi-v6/darwin/x64");
  await mkdir(sibling, { recursive: true });
  const file = path.join(sibling, "unrelated.keep");
  await writeFile(file, "preserved sibling");
  return async () => {
    assert.equal(await readFile(file, "utf8"), "preserved sibling");
    assert.deepEqual(await readdir(sibling), ["unrelated.keep"]);
  };
}
async function cleanStaging(f) {
  const p = path.join(f.packageDirectory, "bin/napi-v6/darwin");
  assert(!(await readdir(p)).some((name) => name.startsWith(".prepare-onnx-")));
}
test("copies only both approved files into absent target and verifies destination", async () => {
  const f = await fixture();
  const dest = await prepareOfficialOnnxSpeechBinding(f);
  assert.deepEqual((await readdir(dest)).sort(), [
    "libonnxruntime.1.31.1.dylib",
    "libonnxruntime.1.dylib",
    "onnxruntime_binding.node",
  ]);
  await cleanStaging(f);
});
test("pending denies before source access", async () => {
  const f = await fixture();
  f.descriptor.targets[f.target].qualification = "pending";
  await f.save();
  await assert.rejects(
    prepareOfficialOnnxSpeechBinding({ ...f, sourceDirectory: path.join(f.root, "absent") }),
    /NATIVE_SPEECH_PAYLOAD_UNQUALIFIED/,
  );
});
test("changed or unknown native bytes deny", async () => {
  const f = await fixture();
  await writeFile(
    path.join(f.sourceDirectory, "bin/napi-v6/darwin/arm64/onnxruntime_binding.node"),
    "unknown",
  );
  await assert.rejects(prepareOfficialOnnxSpeechBinding(f), /ONNX_BINDING_HASH_MISMATCH/);
});
test("extra source member denies", async () => {
  const f = await fixture();
  await writeFile(path.join(f.sourceDirectory, "bin/napi-v6/darwin/arm64/extra.dylib"), "extra");
  await assert.rejects(prepareOfficialOnnxSpeechBinding(f), /ONNX_BINDING_INVENTORY_MISMATCH/);
});
test("missing core descriptor denies", async () => {
  const f = await fixture();
  f.descriptor.targets[f.target].onnxFiles.pop();
  await f.save();
  await assert.rejects(prepareOfficialOnnxSpeechBinding(f), /ONNX_BINDING_DESCRIPTOR_INCOMPLETE/);
});
test("wrong architecture or escaping descriptor denies", async () => {
  const f = await fixture();
  f.descriptor.targets[f.target].onnxFiles[0].name = "../outside";
  await f.save();
  await assert.rejects(prepareOfficialOnnxSpeechBinding(f), /ONNX_BINDING_DESCRIPTOR_INCOMPLETE/);
});
test("wrong destination package version denies", async () => {
  const f = await fixture();
  await writeFile(
    path.join(f.packageDirectory, "package.json"),
    JSON.stringify({ name: "onnxruntime-node", version: "1.24.0" }),
  );
  await assert.rejects(prepareOfficialOnnxSpeechBinding(f), /ONNX_BINDING_VERSION_UNQUALIFIED/);
});
test("existing target never overwritten", async () => {
  const f = await fixture();
  await mkdir(path.join(f.packageDirectory, "bin/napi-v6/darwin/arm64"), { recursive: true });
  await assert.rejects(prepareOfficialOnnxSpeechBinding(f), /ONNX_BINDING_DESTINATION_EXISTS/);
});
test("linked destination parent denies", async () => {
  const f = await fixture();
  await mkdir(path.join(f.root, "outside"));
  await symlink(path.join(f.root, "outside"), path.join(f.packageDirectory, "bin"));
  await assert.rejects(prepareOfficialOnnxSpeechBinding(f), /NATIVE_SPEECH_PATH_LINKED/);
});
test("copied-byte corruption denies and retains unrelated sibling", async () => {
  const f = await fixture();
  const retained = await retainedSibling(f);
  await assert.rejects(
    prepareOfficialOnnxSpeechBinding({
      ...f,
      copyNativeFile: async (from, to) => {
        await copyFile(from, to);
        await writeFile(to, "corrupt");
      },
    }),
    /ONNX_BINDING_HASH_MISMATCH/,
  );
  await cleanStaging(f);
  await retained();
});
test("copy failure preserves original failure and unrelated sibling", async () => {
  const f = await fixture();
  const retained = await retainedSibling(f);
  await assert.rejects(
    prepareOfficialOnnxSpeechBinding({
      ...f,
      copyNativeFile: async () => {
        throw new Error("CONTROL_COPY_FAILED");
      },
    }),
    /CONTROL_COPY_FAILED/,
  );
  await cleanStaging(f);
  await retained();
});

test("linked source native file denies", async () => {
  const f = await fixture();
  const file = path.join(f.sourceDirectory, "bin/napi-v6/darwin/arm64/onnxruntime_binding.node");
  const donor = path.join(f.root, "linked-source.node");
  await copyFile(file, donor);
  await rm(file);
  await symlink(donor, file);
  await assert.rejects(prepareOfficialOnnxSpeechBinding(f), /NATIVE_SPEECH_PATH_LINKED/);
});
