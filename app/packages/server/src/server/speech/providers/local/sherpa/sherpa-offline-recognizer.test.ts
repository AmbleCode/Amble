import { afterEach, expect, test, vi } from "vitest";
import { rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import pino from "pino";
import { engineFiles, getLocalSttEngine, type LocalSttModelId } from "./model-catalog.js";
import { loadSherpaOnnxNode } from "./sherpa-onnx-node-loader.js";
import { SherpaOfflineRecognizerEngine } from "./sherpa-offline-recognizer.js";
import { createTempDirSync, removeTempDirSync } from "../../../../../test-utils/temp-dir.js";
vi.mock("./sherpa-onnx-node-loader.js", () => ({ loadSherpaOnnxNode: vi.fn() }));
const roots: string[] = [];
afterEach(() => {
  vi.mocked(loadSherpaOnnxNode).mockReset();
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

// Create the files a model's engine expects; Parakeet needs real protobuf headers.
function fixture(modelId: LocalSttModelId, content?: (name: string) => Buffer) {
  const root = createTempDirSync("amble-stt-constructor-", { cleanup: "manual" });
  roots.push(root);
  const engine = getLocalSttEngine(modelId);
  for (const name of engineFiles(engine)) {
    const body = content?.(name) ?? Buffer.from([0x3a, 1, 0]);
    writeFileSync(path.join(root, name), name.endsWith(".txt") ? "a 0\n" : body);
  }
  return { root, engine };
}

function fakeNative(construct: (config: unknown) => void) {
  class FakeRecognizer {
    config = { featConfig: { sampleRate: 16000 } };
    constructor(config: unknown) {
      construct(config);
    }
    createStream() {
      return {};
    }
    decode() {}
    getResult() {
      return { text: "" };
    }
  }
  vi.mocked(loadSherpaOnnxNode).mockReturnValue({ OfflineRecognizer: FakeRecognizer });
}

test("malformed parakeet encoder denies before native loader import/call", () => {
  const { root, engine } = fixture("parakeet-tdt-0.6b-v2-int8", (name) =>
    name === "encoder.int8.onnx" ? Buffer.from([0x3a, 100, 0]) : Buffer.from([0x3a, 1, 0]),
  );
  expect(
    () =>
      new SherpaOfflineRecognizerEngine(
        { modelDir: root, engine, catalogId: "parakeet-tdt-0.6b-v2-int8" },
        pino({ level: "silent" }),
      ),
  ).toThrow("LOCAL_STT_MODEL_INVALID");
  expect(loadSherpaOnnxNode).not.toHaveBeenCalled();
});

test("structurally complete parakeet model reaches only a mocked native constructor", () => {
  const { root, engine } = fixture("parakeet-tdt-0.6b-v2-int8");
  const construct = vi.fn();
  fakeNative(construct);
  // No catalogId: canonical identity hashes need the real archive, so this fixture
  // exercises the config/native boundary with the structural checks only.
  const recognizer = new SherpaOfflineRecognizerEngine(
    { modelDir: root, engine },
    pino({ level: "silent" }),
  );
  expect(construct).toHaveBeenCalledTimes(1);
  expect(construct.mock.calls[0]?.[0]).toMatchObject({
    modelConfig: {
      transducer: {
        encoder: path.join(root, "encoder.int8.onnx"),
        decoder: path.join(root, "decoder.int8.onnx"),
        joiner: path.join(root, "joiner.int8.onnx"),
      },
      modelType: "nemo_transducer",
      tokens: path.join(root, "tokens.txt"),
    },
  });
  expect(recognizer.sampleRate).toBe(16000);
});

test("Whisper builds the whisper block and leaves language detection on", () => {
  const { root, engine } = fixture("whisper-base");
  const construct = vi.fn();
  fakeNative(construct);
  const recognizer = new SherpaOfflineRecognizerEngine(
    { modelDir: root, engine },
    pino({ level: "silent" }),
  );
  expect(recognizer.sampleRate).toBe(16000);
  const config = construct.mock.calls[0]?.[0] as {
    modelConfig: Record<string, unknown>;
  };
  expect(config.modelConfig).toMatchObject({
    whisper: {
      encoder: path.join(root, "base-encoder.int8.onnx"),
      decoder: path.join(root, "base-decoder.int8.onnx"),
      language: "",
      task: "transcribe",
    },
    tokens: path.join(root, "base-tokens.txt"),
  });
  expect(config.modelConfig).not.toHaveProperty("transducer");
});

test("Dolphin builds the dolphin block", () => {
  const { root, engine } = fixture("dolphin-base-int8");
  const construct = vi.fn();
  fakeNative(construct);
  const recognizer = new SherpaOfflineRecognizerEngine(
    { modelDir: root, engine },
    pino({ level: "silent" }),
  );
  expect(recognizer.sampleRate).toBe(16000);
  const config = construct.mock.calls[0]?.[0] as {
    modelConfig: Record<string, unknown>;
  };
  expect(config.modelConfig).toMatchObject({
    dolphin: { model: path.join(root, "model.int8.onnx") },
    tokens: path.join(root, "tokens.txt"),
  });
});

test("GigaAM uses the transducer block with its own file names", () => {
  const { root, engine } = fixture("giga-am-v3-ru");
  const construct = vi.fn();
  fakeNative(construct);
  const recognizer = new SherpaOfflineRecognizerEngine(
    { modelDir: root, engine },
    pino({ level: "silent" }),
  );
  expect(recognizer.sampleRate).toBe(16000);
  expect(construct.mock.calls[0]?.[0]).toMatchObject({
    modelConfig: {
      transducer: {
        encoder: path.join(root, "encoder.int8.onnx"),
        decoder: path.join(root, "decoder.onnx"),
        joiner: path.join(root, "joiner.onnx"),
      },
      tokens: path.join(root, "tokens.txt"),
    },
  });
});

test("a missing engine file denies before the native loader", () => {
  const { root, engine } = fixture("whisper-tiny-en");
  rmSync(path.join(root, "tiny.en-encoder.int8.onnx"));
  expect(
    () => new SherpaOfflineRecognizerEngine({ modelDir: root, engine }, pino({ level: "silent" })),
  ).toThrow("Missing whisper model file");
  expect(loadSherpaOnnxNode).not.toHaveBeenCalled();
});
