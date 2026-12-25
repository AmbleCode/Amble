import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, realpath, rm, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { prepareLocalArm64 } from "./local-arm64-preparation-launcher.mjs";
const parent = await realpath(process.env.AMBLE_SPEECH_CONTROL_OUTPUT ?? os.tmpdir());
const owned = await realpath(await mkdtemp(path.join(parent, "amble-local-arm64-control-")));
after(async () => {
  assert.equal(path.dirname(owned), parent);
  assert(path.basename(owned).startsWith("amble-local-arm64-control-"));
  assert.equal(await realpath(owned), owned);
  await rm(owned, { recursive: true, force: false });
});
const integrity =
  process.env.AMBLE_SPEECH_PROPOSAL_INTEGRITY ??
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../src/server/speech/providers/local/sherpa/native-runtime/integrity.cjs",
  );
test("launcher rejects unknown and Intel target before accessing paths", async () => {
  for (const target of ["unknown", "darwin-x64"])
    await assert.rejects(prepareLocalArm64({ target }), /NATIVE_LOCAL_TARGET_INVALID/);
});
test("launcher pending denial precedes quarantine and source access", async () => {
  const runtimeDirectory = path.join(owned, "pending");
  await mkdir(runtimeDirectory);
  await copyFile(integrity, path.join(runtimeDirectory, "integrity.cjs"));
  const bytes = Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      sherpaVersion: "2.0.3",
      targets: { "darwin-arm64": { qualification: "pending", files: [], onnxFiles: [] } },
    }),
  );
  await writeFile(path.join(runtimeDirectory, "source.json"), bytes);
  const expectedDescriptorSha256 = createHash("sha256").update(bytes).digest("hex");
  await assert.rejects(
    prepareLocalArm64({ runtimeDirectory, expectedDescriptorSha256 }),
    /NATIVE_SPEECH_PAYLOAD_UNQUALIFIED/,
  );
  assert.deepEqual((await readdir(runtimeDirectory)).sort(), ["integrity.cjs", "source.json"]);
});
test("launcher changed control denies before any target mutation", async () => {
  const runtimeDirectory = path.join(owned, "changed");
  await mkdir(runtimeDirectory);
  await copyFile(integrity, path.join(runtimeDirectory, "integrity.cjs"));
  await writeFile(path.join(runtimeDirectory, "source.json"), "{}");
  await assert.rejects(
    prepareLocalArm64({ runtimeDirectory, expectedDescriptorSha256: "0".repeat(64) }),
    /NATIVE_LOCAL_CONTROL_HASH_MISMATCH/,
  );
});
