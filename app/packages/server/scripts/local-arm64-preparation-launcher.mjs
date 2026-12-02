import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { quarantinePristineArm64Onnx } from "./quarantine-stock-onnx-arm64.mjs";
import { prepareOfficialOnnxSpeechBinding } from "./prepare-onnx-speech-binding.mjs";

// Review-only launcher: each invocation supplies an approved bound runtime descriptor.
// Canonical Main/pending descriptor is never changed by this launcher.
export async function prepareLocalArm64({
  target = "darwin-arm64",
  serverRoot,
  runtimeDirectory,
  expectedDescriptorSha256,
  sherpaSourceDirectory,
  onnxSourceDirectory,
  onnxPackageDirectory,
  evidenceDirectory,
  receiptPath,
}) {
  if (target !== "darwin-arm64") throw new Error("NATIVE_LOCAL_TARGET_INVALID");
  const require = createRequire(import.meta.url);
  const integrity = require(path.join(runtimeDirectory, "integrity.cjs"));
  integrity.assertUnlinked(path.join(runtimeDirectory, "source.json"));
  const descriptorBytes = await readFile(path.join(runtimeDirectory, "source.json"));
  if (
    !/^[a-f0-9]{64}$/.test(expectedDescriptorSha256 ?? "") ||
    createHash("sha256").update(descriptorBytes).digest("hex") !== expectedDescriptorSha256
  )
    throw new Error("NATIVE_LOCAL_CONTROL_HASH_MISMATCH");
  const descriptor = JSON.parse(descriptorBytes);
  integrity.assertTarget(target, descriptor);
  // Fully validate both immutable input trees BEFORE quarantining the installed stock leaf.
  integrity.verifyNativeSpeechPayload(sherpaSourceDirectory, target, descriptor);
  integrity.verifyOfficialOnnxBinding(target, descriptor, () => onnxSourceDirectory);
  const record = descriptor.targets[target];
  const required = [
    "bin/napi-v6/darwin/arm64/libonnxruntime.1.31.1.dylib",
    "bin/napi-v6/darwin/arm64/libonnxruntime.1.dylib",
    "bin/napi-v6/darwin/arm64/onnxruntime_binding.node",
  ].sort();
  if (
    record.onnxFiles.length !== 3 ||
    record.onnxFiles
      .map((row) => row.name)
      .sort()
      .join(",") !== required.join(",")
  )
    throw new Error("ONNX_BINDING_DESCRIPTOR_INCOMPLETE");
  const core = record.files.find((row) => row.name === "libonnxruntime.1.31.1.dylib");
  const onnxCore = record.onnxFiles.find((row) =>
    row.name.endsWith("/libonnxruntime.1.31.1.dylib"),
  );
  if (!core || core.bytes !== onnxCore.bytes || core.sha256 !== onnxCore.sha256)
    throw new Error("NATIVE_LOCAL_ONNX_CORE_IDENTITY_MISMATCH");
  // The helper will enforce exact source-leaf membership again during staging.
  const { readdir } = await import("node:fs/promises");
  if (
    (await readdir(path.join(onnxSourceDirectory, "bin/napi-v6/darwin/arm64"))).sort().join(",") !==
    ["libonnxruntime.1.31.1.dylib", "libonnxruntime.1.dylib", "onnxruntime_binding.node"]
      .sort()
      .join(",")
  )
    throw new Error("ONNX_BINDING_INVENTORY_MISMATCH");
  const report = {
    target,
    expectedDescriptorSha256,
    serverRoot,
    runtimeDirectory,
    sherpaSourceDirectory,
    onnxSourceDirectory,
    onnxPackageDirectory,
    evidenceDirectory,
    productionAdmission: false,
    steps: [],
    success: false,
  };
  // Allocate receipt before any target move so failures cannot masquerade as readiness.
  await writeFile(receiptPath, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  try {
    const quarantined = await quarantinePristineArm64Onnx({
      target,
      packageDirectory: onnxPackageDirectory,
      evidenceDirectory,
      runtimeDirectory,
      expectedDescriptorSha256,
    });
    report.steps.push({ step: "stock-quarantine", receipt: quarantined });
    const official = await prepareOfficialOnnxSpeechBinding({
      target,
      sourceDirectory: onnxSourceDirectory,
      packageDirectory: onnxPackageDirectory,
      runtimeDirectory,
    });
    report.steps.push({ step: "official-binding-prepared", path: official });
    const { prepareSpeechRuntime } = await import(
      pathToFileURL(path.join(serverRoot, "scripts/prepare-speech-runtime.mjs")).href
    );
    const sherpa = await prepareSpeechRuntime({
      target,
      sourceDirectory: sherpaSourceDirectory,
      runtimeDirectory,
    });
    report.steps.push({ step: "existing-sherpa-source-prepared", path: sherpa });
    integrity.verifyNativeSpeechPayload(sherpa, target, descriptor);
    integrity.verifyOfficialOnnxBinding(target, descriptor, () => onnxPackageDirectory);
    report.success = true;
    return report;
  } catch (error) {
    report.failure = { name: error.name, message: error.message };
    // Preserve quarantine and partial outputs as failed evidence. Never roll stock back over new bytes.
    throw error;
  } finally {
    await writeFile(receiptPath, JSON.stringify(report, null, 2) + "\n");
  }
}
