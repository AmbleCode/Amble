// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, expect, test, vi } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  getLocalSpeechModelDir,
  getLocalSpeechModelReadiness,
  isLocalSpeechModelReady,
  listMissingLocalSpeechModels,
} from "./models.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";
vi.mock("./kokoro/index.js", () => ({
  isCleanKokoroModelReady: vi.fn(async () => true),
  ensureCleanKokoroModel: vi.fn(),
}));
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) removeTempDirSync(root);
});
function fixture() {
  const root = createTempDirSync("amble-parakeet-readiness-", { cleanup: "manual" });
  roots.push(root);
  return root;
}
test("missing and invalid retained models have distinct readiness", async () => {
  const root = fixture();
  const id = "parakeet-tdt-0.6b-v2-int8";
  expect(await getLocalSpeechModelReadiness(root, id)).toEqual({ status: "missing" });
  const dir = getLocalSpeechModelDir(root, id);
  mkdirSync(dir, { recursive: true });
  for (const name of ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"])
    writeFileSync(path.join(dir, name), "x");
  const readiness = await getLocalSpeechModelReadiness(root, id);
  expect(readiness.status).toBe("invalid");
  expect(await isLocalSpeechModelReady(root, id)).toBe(false);
  if (readiness.status === "invalid") {
    expect(readiness.error).toContain("LOCAL_STT_MODEL_INVALID: " + id);
    expect(readiness.error).not.toContain(root);
  }
  expect(readFileSync(path.join(dir, "encoder.int8.onnx"), "utf8")).toBe("x");
});
test("valid v3 structural files retain readiness", async () => {
  const root = fixture();
  const id = "parakeet-tdt-0.6b-v3-int8";
  const dir = getLocalSpeechModelDir(root, id);
  mkdirSync(dir, { recursive: true });
  for (const name of ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"])
    writeFileSync(path.join(dir, name), Buffer.from([0x3a, 1, 0]));
  writeFileSync(path.join(dir, "tokens.txt"), "a 0\n");
  expect(await getLocalSpeechModelReadiness(root, id)).toEqual({ status: "ready" });
});
test("Kokoro retains its own admission owner", async () => {
  expect(await getLocalSpeechModelReadiness(fixture(), "kokoro-en-v0_19")).toEqual({
    status: "ready",
  });
});

test.each(["parakeet-tdt-0.6b-v2-int8", "kokoro-en-v0_19"] as const)(
  "cancelled readiness propagates safe cancellation (%s)",
  async (id) => {
    const abort = new AbortController();
    abort.abort(new Error("C:\\private\\retained-model"));
    await expect(getLocalSpeechModelReadiness(fixture(), id, abort.signal)).rejects.toMatchObject({
      name: "AbortError",
      message: "Local speech model admission cancelled.",
    });
    await expect(isLocalSpeechModelReady(fixture(), id, abort.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  },
);

test("missing-model inventory excludes only admitted models and preserves invalid data", async () => {
  const root = fixture();
  const id = "parakeet-tdt-0.6b-v3-int8";
  expect(await listMissingLocalSpeechModels({ modelsDir: root, modelIds: [id] })).toEqual([id]);
  const dir = getLocalSpeechModelDir(root, id);
  mkdirSync(dir, { recursive: true });
  for (const file of ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"])
    writeFileSync(path.join(dir, file), Buffer.from([0x3a, 1, 0]));
  writeFileSync(path.join(dir, "tokens.txt"), "a 0\n");
  expect(await listMissingLocalSpeechModels({ modelsDir: root, modelIds: [id] })).toEqual([]);
  writeFileSync(path.join(dir, "encoder.int8.onnx"), "truncated");
  expect(await listMissingLocalSpeechModels({ modelsDir: root, modelIds: [id] })).toEqual([id]);
  expect(readFileSync(path.join(dir, "encoder.int8.onnx"), "utf8")).toBe("truncated");
});
