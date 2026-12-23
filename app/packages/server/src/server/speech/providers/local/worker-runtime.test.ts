import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import pino from "pino";
import { afterEach, describe, expect, it } from "vitest";

import { getLocalSpeechModelDir, type LocalSpeechModelId } from "./models.js";
import type { KokoroTTS } from "./kokoro/index.js";
import { getSherpaOnnxModelSpec } from "./sherpa/model-catalog.js";
import type { SherpaOnnxNodeModule } from "./sherpa/sherpa-onnx-node-loader.js";
import { LocalSpeechWorkerRuntime } from "./worker-runtime.js";
import type {
  LocalSpeechWorkerConfig,
  LocalSpeechWorkerToParentMessage,
} from "./worker-protocol.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    removeTempDirSync(dir);
  }
});

function makeRootWithKoreanSegment(): string {
  const root = createTempDirSync("paseo-worker-runtime-", { cleanup: "manual" });
  tempDirs.push(root);
  return root;
}

function populateDummyModel(modelsDir: string, modelId: LocalSpeechModelId): void {
  const spec = getSherpaOnnxModelSpec(modelId);
  const modelDir = getLocalSpeechModelDir(modelsDir, modelId);
  mkdirSync(modelDir, { recursive: true });
  for (const rel of spec.requiredFiles) {
    const target = path.join(modelDir, rel);
    if (rel.includes(".")) {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, "dummy");
    } else {
      mkdirSync(target, { recursive: true });
    }
  }
}

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(collectStrings);
  }
  return [];
}

describe("LocalSpeechWorkerRuntime", () => {
  it("chdirs into non-ASCII modelsDir and passes pure ASCII relative paths for STT and VAD", async () => {
    const parentCwdBefore = process.cwd();
    const root = makeRootWithKoreanSegment();
    const modelsDir = path.join(root, "한글사용자", ".paseo", "models", "local-speech");
    // Not a Parakeet model: those prove their identity, which placeholder files cannot.
    populateDummyModel(modelsDir, "giga-am-v3-ru");

    const observedChdirs: string[] = [];
    const capturedRecognizerConfigs: unknown[] = [];
    const capturedTtsConfigs: unknown[] = [];
    const capturedVadConfigs: unknown[] = [];

    // Use a lightweight virtual cwd tracker so the Vitest process cwd never drifts,
    // while verifying the runtime creates missing files relative to the chdir target.
    let virtualCwd = parentCwdBefore;
    const fakeNative: SherpaOnnxNodeModule = {
      OfflineRecognizer: class {
        config = { featConfig: { sampleRate: 16000 } };
        constructor(config: unknown) {
          capturedRecognizerConfigs.push(config);
        }
        createStream() {
          return { acceptWaveform() {}, free() {} };
        }
        decode() {}
        getResult() {
          return { text: "" };
        }
        free() {}
      } as unknown as SherpaOnnxNodeModule["OfflineRecognizer"],
      Vad: class {
        constructor(config: unknown) {
          capturedVadConfigs.push(config);
        }
        acceptWaveform() {}
        isDetected() {
          return false;
        }
        isEmpty() {
          return true;
        }
        flush() {}
        reset() {}
      } as unknown as SherpaOnnxNodeModule["Vad"],
      CircularBuffer: class {
        push() {}
        get() {
          return new Float32Array(0);
        }
        pop() {}
        size() {
          return 0;
        }
        head() {
          return 0;
        }
        reset() {}
      } as unknown as SherpaOnnxNodeModule["CircularBuffer"],
    };

    const events: LocalSpeechWorkerToParentMessage[] = [];
    const runtime = new LocalSpeechWorkerRuntime({
      logger: pino({ level: "silent" }),
      sendToParent: (msg) => events.push(msg),
      loadNative: () => fakeNative,
      createTts: (ttsConfig) => {
        capturedTtsConfigs.push(ttsConfig);
        return {
          async synthesizeSpeech() {
            return { stream: Readable.from([Buffer.alloc(4)]), format: "pcm;rate=24000" };
          },
          free() {},
        } as unknown as KokoroTTS;
      },
      fileExists: (filePath) => {
        const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(virtualCwd, filePath);
        return resolved.startsWith(modelsDir) && existsSync(resolved);
      },
      chdir: (dir) => {
        observedChdirs.push(dir);
        virtualCwd = dir;
      },
      ensureVadModel: async (dir) => path.join(dir, "silero-vad", "silero_vad.onnx"),
    });

    const config: LocalSpeechWorkerConfig = {
      modelsDir,
      voiceSttModel: "giga-am-v3-ru",
      dictationSttModel: "giga-am-v3-ru",
      voiceTtsModel: "kokoro-en-v0_19",
    };

    await runtime.handleRequest({
      type: "session.create",
      requestId: "req-stt",
      config,
      sessionId: "s-stt",
      kind: "dictationStt",
    });

    await runtime.handleRequest({
      type: "session.create",
      requestId: "req-vad",
      config,
      sessionId: "s-vad",
      kind: "vad",
    });

    await runtime.handleRequest({
      type: "tts.synthesize",
      requestId: "req-tts",
      config,
      text: "Hello world",
    });

    expect(observedChdirs).toEqual([modelsDir]);

    expect(capturedRecognizerConfigs[0]).toMatchObject({
      modelConfig: {
        transducer: {
          encoder:
            "sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16/encoder.int8.onnx",
          decoder: "sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16/decoder.onnx",
          joiner: "sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16/joiner.onnx",
        },
        tokens: "sherpa-onnx-nemo-transducer-punct-giga-am-v3-russian-2025-12-16/tokens.txt",
      },
    });

    expect(capturedVadConfigs[0]).toMatchObject({
      sileroVad: {
        model: "silero-vad/silero_vad.onnx",
      },
    });

    expect(capturedTtsConfigs[0]).toMatchObject({
      preset: "kokoro-en-v0_19",
      modelDir: getLocalSpeechModelDir(modelsDir, "kokoro-en-v0_19"),
      modelsDir,
    });

    for (const cfg of [...capturedRecognizerConfigs, ...capturedVadConfigs]) {
      for (const str of collectStrings(cfg)) {
        expect(str).not.toContain("한글사용자");
      }
    }

    expect(process.cwd()).toBe(parentCwdBefore);
    runtime.dispose();
  });

  it("creates missing modelsDir before chdir, speaks from a second modelsDir, and falls back when VAD provisioning fails", async () => {
    const root = makeRootWithKoreanSegment();
    const missingModelsDir = path.join(root, "한글사용자", "custom-missing-models");
    const customModelsDirB = path.join(root, "한글사용자", "custom-models-b");

    const chdirCalls: string[] = [];
    const mkdirCalls: string[] = [];
    const vadConfigs: unknown[] = [];
    const ttsConfigs: unknown[] = [];
    let virtualCwd = process.cwd();

    const fakeNative: SherpaOnnxNodeModule = {
      OfflineRecognizer: class {
        free() {}
      } as unknown as SherpaOnnxNodeModule["OfflineRecognizer"],
      Vad: class {
        constructor(config: unknown) {
          vadConfigs.push(config);
        }
        acceptWaveform() {}
        isDetected() {
          return false;
        }
        isEmpty() {
          return true;
        }
        flush() {}
        reset() {}
      } as unknown as SherpaOnnxNodeModule["Vad"],
      CircularBuffer: class {
        push() {}
        get() {
          return new Float32Array(0);
        }
        pop() {}
        size() {
          return 0;
        }
        head() {
          return 0;
        }
        reset() {}
      } as unknown as SherpaOnnxNodeModule["CircularBuffer"],
    };

    const runtime = new LocalSpeechWorkerRuntime({
      logger: pino({ level: "silent" }),
      sendToParent: () => {},
      loadNative: () => fakeNative,
      isTtsModelReady: async () => true,
      createTts: (ttsConfig) => {
        ttsConfigs.push(ttsConfig);
        return {
          async synthesizeSpeech() {
            return { stream: Readable.from([Buffer.alloc(4)]), format: "pcm;rate=24000" };
          },
          free() {},
        } as unknown as KokoroTTS;
      },
      mkdirSync: (dir, opts) => {
        mkdirCalls.push(dir);
        mkdirSync(dir, opts);
      },
      chdir: (dir) => {
        chdirCalls.push(dir);
        virtualCwd = dir;
      },
      fileExists: (filePath) => {
        const resolved = path.isAbsolute(filePath) ? filePath : path.resolve(virtualCwd, filePath);
        return existsSync(resolved);
      },
      ensureVadModel: async () => {
        throw new Error("read-only modelsDir");
      },
    });

    const configA: LocalSpeechWorkerConfig = {
      modelsDir: missingModelsDir,
      voiceSttModel: "parakeet-tdt-0.6b-v2-int8",
      dictationSttModel: "parakeet-tdt-0.6b-v2-int8",
      voiceTtsModel: "kokoro-en-v0_19",
    };

    // VAD provisioning fails -> falls back to bundled asset without throwing out-of-root error
    await runtime.handleRequest({
      type: "session.create",
      requestId: "req-vad-fallback",
      config: configA,
      sessionId: "s-vad-fallback",
      kind: "vad",
    });

    expect(mkdirCalls).toEqual([missingModelsDir]);
    expect(chdirCalls).toEqual([missingModelsDir]);
    expect((vadConfigs[0] as { sileroVad: { model: string } }).sileroVad.model).toMatch(
      /silero_vad\.onnx$/,
    );

    // Switching to a second custom modelsDir re-chdirs and gives Kokoro full paths
    await runtime.handleRequest({
      type: "tts.synthesize",
      requestId: "req-tts-b",
      config: {
        ...configA,
        modelsDir: customModelsDirB,
        voiceTtsModel: "kokoro-int8-multi-lang-v1_0",
      },
      text: "Hello",
    });

    expect(chdirCalls).toEqual([missingModelsDir, customModelsDirB]);
    expect(ttsConfigs[0]).toMatchObject({
      preset: "kokoro-int8-multi-lang-v1_0",
      modelDir: getLocalSpeechModelDir(customModelsDirB, "kokoro-int8-multi-lang-v1_0"),
    });

    runtime.dispose();
  });

  it("falls back to bundled Silero VAD when modelsDir cannot be created or entered", async () => {
    const vadConfigs: unknown[] = [];
    const fakeNative: SherpaOnnxNodeModule = {
      OfflineRecognizer: class {
        free() {}
      } as unknown as SherpaOnnxNodeModule["OfflineRecognizer"],
      Vad: class {
        constructor(config: unknown) {
          vadConfigs.push(config);
        }
        acceptWaveform() {}
        isDetected() {
          return false;
        }
        isEmpty() {
          return true;
        }
        flush() {}
        reset() {}
      } as unknown as SherpaOnnxNodeModule["Vad"],
      CircularBuffer: class {
        push() {}
        get() {
          return new Float32Array(0);
        }
        pop() {}
        size() {
          return 0;
        }
        head() {
          return 0;
        }
        reset() {}
      } as unknown as SherpaOnnxNodeModule["CircularBuffer"],
    };

    const responses: LocalSpeechWorkerToParentMessage[] = [];
    const runtime = new LocalSpeechWorkerRuntime({
      logger: pino({ level: "silent" }),
      sendToParent: (msg) => responses.push(msg),
      loadNative: () => fakeNative,
      mkdirSync: () => {
        throw new Error("EROFS: read-only file system");
      },
      chdir: () => {
        throw new Error("should not chdir when mkdir fails");
      },
    });

    await runtime.handleMessage({
      type: "session.create",
      requestId: "req-vad-ro",
      config: {
        modelsDir: "/readonly/한글사용자/models",
        voiceSttModel: "parakeet-tdt-0.6b-v2-int8",
        dictationSttModel: "parakeet-tdt-0.6b-v2-int8",
        voiceTtsModel: "kokoro-en-v0_19",
      },
      sessionId: "s-vad-ro",
      kind: "vad",
    });

    expect(responses).toContainEqual({
      type: "response",
      requestId: "req-vad-ro",
      ok: true,
      result: { requiredSampleRate: 16000 },
    });
    expect((vadConfigs[0] as { sileroVad: { model: string } }).sileroVad.model).toMatch(
      /silero_vad\.onnx$/,
    );

    runtime.dispose();
  });
});
