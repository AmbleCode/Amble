import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { writeFileSync, rmSync, symlinkSync, mkdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createTempDirSync, removeTempDirSync } from "../../../../../../test-utils/temp-dir.js";

const require = createRequire(import.meta.url);
interface Descriptor {
  schemaVersion: number;
  sherpaVersion: string;
  targets: Record<
    string,
    {
      qualification: string;
      files: Array<{ name: string; bytes: number; sha256: string }>;
      onnxFiles?: Array<{ name: string; bytes: number; sha256: string }>;
    }
  >;
}
const { verifyNativeSpeechPayload, verifyOfficialOnnxBinding } = require("./integrity.cjs") as {
  verifyNativeSpeechPayload(root: string, target: string, descriptor: Descriptor): string;
  verifyOfficialOnnxBinding(
    target: string,
    descriptor: Descriptor,
    resolvePackage: () => string,
  ): string;
};
const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) removeTempDirSync(directory);
});
function fixture() {
  const root = createTempDirSync("amble-native-fixture-", { cleanup: "manual" });
  directories.push(root);
  const files = ["sherpa-onnx.node", "sherpa-onnx-c-api.dll"].map((name) => {
    const bytes = Buffer.from(`not executable: test-only ${name}`);
    writeFileSync(path.join(root, name), bytes);
    return { name, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  });
  const descriptor: Descriptor = {
    schemaVersion: 1,
    sherpaVersion: "2.0.3",
    targets: { "win32-x64": { qualification: "qualified", files } },
  };
  return { root, descriptor };
}
describe("strict prepared native speech integrity", () => {
  it("denies the previous sherpa pin even with matching payload bytes", () => {
    const { root, descriptor } = fixture();
    descriptor.sherpaVersion = "1.12.28";
    expect(() => verifyNativeSpeechPayload(root, "win32-x64", descriptor)).toThrow(
      "NATIVE_SPEECH_PAYLOAD_UNQUALIFIED",
    );
  });
  it("denies missing ONNX qualification before package resolution and verifies pinned bytes and version", () => {
    const { root, descriptor } = fixture();
    let resolutions = 0;
    const resolvePackage = () => {
      resolutions++;
      return root;
    };
    expect(() => verifyOfficialOnnxBinding("win32-x64", descriptor, resolvePackage)).toThrow(
      "ONNX_BINDING_UNQUALIFIED",
    );
    expect(resolutions).toBe(0);
    const name = "bin/napi-v3/win32/x64/onnxruntime_binding.node";
    const bytes = Buffer.from("non-executable ONNX fixture");
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), bytes);
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "onnxruntime-node", version: "1.31.1" }),
    );
    descriptor.targets["win32-x64"].onnxFiles = [
      { name, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") },
    ];
    expect(verifyOfficialOnnxBinding("win32-x64", descriptor, resolvePackage)).toBe(root);
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "onnxruntime-node", version: "1.23.2" }),
    );
    expect(() => verifyOfficialOnnxBinding("win32-x64", descriptor, resolvePackage)).toThrow(
      "ONNX_BINDING_VERSION_UNQUALIFIED",
    );
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "onnxruntime-node", version: "1.31.1" }),
    );
    writeFileSync(path.join(root, name), "tampered");
    expect(() => verifyOfficialOnnxBinding("win32-x64", descriptor, resolvePackage)).toThrow(
      "ONNX_BINDING_HASH_MISMATCH",
    );
    writeFileSync(
      path.join(root, "package.json"),
      JSON.stringify({ name: "onnxruntime-node", version: "1.23.3" }),
    );
    expect(() => verifyOfficialOnnxBinding("win32-x64", descriptor, resolvePackage)).toThrow(
      "ONNX_BINDING_VERSION_UNQUALIFIED",
    );
  });
  it("denies pending qualification despite matching bytes", () => {
    const { root, descriptor } = fixture();
    descriptor.targets["win32-x64"].qualification = "pending";
    expect(() => verifyNativeSpeechPayload(root, "win32-x64", descriptor)).toThrow(
      "NATIVE_SPEECH_PAYLOAD_UNQUALIFIED",
    );
  });
  it("admits exact fixture membership, rejects tampering and duplicate stock payloads", () => {
    const { root, descriptor } = fixture();
    expect(verifyNativeSpeechPayload(root, "win32-x64", descriptor)).toBe(root);
    writeFileSync(path.join(root, "stock-espeak.dll"), "unreviewed");
    expect(() => verifyNativeSpeechPayload(root, "win32-x64", descriptor)).toThrow(
      "NATIVE_SPEECH_PAYLOAD_INVENTORY_MISMATCH",
    );
    rmSync(path.join(root, "stock-espeak.dll"));
    writeFileSync(path.join(root, "sherpa-onnx.node"), "changed");
    expect(() => verifyNativeSpeechPayload(root, "win32-x64", descriptor)).toThrow(
      "NATIVE_SPEECH_PAYLOAD_HASH_MISMATCH",
    );
  });
  it("denies linked roots and unknown platforms", () => {
    const { root, descriptor } = fixture();
    const link = `${root}-link`;
    directories.push(link);
    symlinkSync(root, link, process.platform === "win32" ? "junction" : "dir");
    expect(() => verifyNativeSpeechPayload(link, "win32-x64", descriptor)).toThrow(
      "NATIVE_SPEECH_PATH_LINKED",
    );
    expect(() => verifyNativeSpeechPayload(root, "darwin-arm64", descriptor)).toThrow(
      "NATIVE_SPEECH_PAYLOAD_UNQUALIFIED",
    );
  });
});
