import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import {
  quarantinePristineArm64Onnx,
  pristineStockArm64Files,
} from "./quarantine-stock-onnx-arm64.mjs";
const canonicalParent = await realpath(process.env.AMBLE_SPEECH_CONTROL_OUTPUT ?? os.tmpdir());
const owned = await realpath(
  await mkdtemp(path.join(canonicalParent, "amble-onnx-quarantine-control-")),
);
const integrity =
  process.env.AMBLE_SPEECH_PROPOSAL_INTEGRITY ??
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../src/server/speech/providers/local/sherpa/native-runtime/integrity.cjs",
  );
after(async () => {
  assert.equal(path.dirname(owned), canonicalParent);
  assert(path.basename(owned).startsWith("amble-onnx-quarantine-control-"));
  assert.equal(await realpath(owned), owned);
  await rm(owned, { recursive: true, force: false });
});
let sequence = 0;
async function fixture() {
  const root = path.join(owned, String(++sequence));
  const packageDirectory = path.join(root, "package");
  const runtimeDirectory = path.join(root, "runtime");
  const evidenceDirectory = path.join(root, "evidence");
  await mkdir(path.join(packageDirectory, "bin/napi-v6/darwin/arm64"), { recursive: true });
  await mkdir(runtimeDirectory);
  await mkdir(evidenceDirectory);
  await copyFile(integrity, path.join(runtimeDirectory, "integrity.cjs"));
  await writeFile(
    path.join(packageDirectory, "package.json"),
    JSON.stringify({ name: "onnxruntime-node", version: "1.31.1" }),
  );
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
      },
    },
  };
  const file = path.join(runtimeDirectory, "source.json");
  await writeFile(file, JSON.stringify(descriptor));
  const expectedDescriptorSha256 = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
  return {
    root,
    packageDirectory,
    runtimeDirectory,
    evidenceDirectory,
    target: "darwin-arm64",
    expectedDescriptorSha256,
    descriptor,
  };
}
async function invalidStock(f) {
  for (const row of pristineStockArm64Files)
    await writeFile(
      path.join(f.packageDirectory, "bin/napi-v6/darwin/arm64", row.name),
      "invalid stock",
    );
}
test("unknown and Intel target denied before filesystem access", async () => {
  for (const target of ["darwin-x64", "unknown"])
    await assert.rejects(quarantinePristineArm64Onnx({ target }), /ONNX_QUARANTINE_TARGET_INVALID/);
});
test("pending denies and preserves stock paths", async () => {
  const f = await fixture();
  await invalidStock(f);
  f.descriptor.targets[f.target].qualification = "pending";
  const file = path.join(f.runtimeDirectory, "source.json");
  await writeFile(file, JSON.stringify(f.descriptor));
  f.expectedDescriptorSha256 = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
  await assert.rejects(quarantinePristineArm64Onnx(f), /NATIVE_SPEECH_PAYLOAD_UNQUALIFIED/);
  assert.deepEqual(await readdir(f.evidenceDirectory), []);
  assert.equal(
    (await readdir(path.join(f.packageDirectory, "bin/napi-v6/darwin/arm64"))).length,
    3,
  );
});
test("control hash mismatch denies without moving", async () => {
  const f = await fixture();
  await invalidStock(f);
  await assert.rejects(
    quarantinePristineArm64Onnx({ ...f, expectedDescriptorSha256: "0".repeat(64) }),
    /ONNX_QUARANTINE_CONTROL_HASH_MISMATCH/,
  );
  assert.deepEqual(await readdir(f.evidenceDirectory), []);
});
test("changed stock bytes deny without moving", async () => {
  const f = await fixture();
  await invalidStock(f);
  await assert.rejects(quarantinePristineArm64Onnx(f), /ONNX_STOCK_HASH_MISMATCH/);
  assert.deepEqual(await readdir(f.evidenceDirectory), []);
});
test("unknown stock member denies without moving", async () => {
  const f = await fixture();
  await invalidStock(f);
  await writeFile(path.join(f.packageDirectory, "bin/napi-v6/darwin/arm64/unknown.node"), "extra");
  await assert.rejects(quarantinePristineArm64Onnx(f), /ONNX_STOCK_INVENTORY_MISMATCH/);
  assert.deepEqual(await readdir(f.evidenceDirectory), []);
});
if (process.env.AMBLE_SPEECH_PRISTINE_STOCK_DONOR)
  test("exact stock leaf moves intact, retains unrelated Intel sibling, and is never deleted", async () => {
    const f = await fixture();
    const donor = await realpath(process.env.AMBLE_SPEECH_PRISTINE_STOCK_DONOR);
    for (const row of pristineStockArm64Files)
      await copyFile(
        path.join(donor, row.name),
        path.join(f.packageDirectory, "bin/napi-v6/darwin/arm64", row.name),
      );
    const sibling = path.join(f.packageDirectory, "bin/napi-v6/darwin/x64");
    await mkdir(sibling);
    await writeFile(path.join(sibling, "keep"), "unrelated sibling");
    const result = await quarantinePristineArm64Onnx(f);
    assert.equal(result.completed, true);
    assert.equal(await readFile(path.join(sibling, "keep"), "utf8"), "unrelated sibling");
    assert.deepEqual(await readdir(path.join(f.packageDirectory, "bin/napi-v6/darwin")), ["x64"]);
    assert.deepEqual(
      (await readdir(result.preservedPath)).sort(),
      pristineStockArm64Files.map((row) => row.name).sort(),
    );
    assert.equal(
      JSON.parse(
        await readFile(
          path.join(path.dirname(result.preservedPath), "quarantine-receipt.json"),
          "utf8",
        ),
      ).completed,
      true,
    );
  });

if (process.env.AMBLE_SPEECH_PRISTINE_STOCK_DONOR)
  test("stock mode mismatch alone denies without moving", async () => {
    const f = await fixture();
    const donor = await realpath(process.env.AMBLE_SPEECH_PRISTINE_STOCK_DONOR);
    for (const row of pristineStockArm64Files)
      await copyFile(
        path.join(donor, row.name),
        path.join(f.packageDirectory, "bin/napi-v6/darwin/arm64", row.name),
      );
    await chmod(
      path.join(f.packageDirectory, "bin/napi-v6/darwin/arm64/onnxruntime_binding.node"),
      0o600,
    );
    await assert.rejects(quarantinePristineArm64Onnx(f), /ONNX_STOCK_HASH_MISMATCH/);
    assert.deepEqual(await readdir(f.evidenceDirectory), []);
  });
