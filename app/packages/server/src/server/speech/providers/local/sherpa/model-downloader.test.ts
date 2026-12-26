// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
  readdirSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import pino from "pino";

import { ensureSherpaOnnxModel, getSherpaOnnxModelDir } from "./model-downloader.js";
import { getSherpaOnnxModelSpec } from "./model-catalog.js";
import { spawnProcess } from "../../../../../utils/spawn.js";
import * as kokoro from "../kokoro/index.js";

vi.mock("../../../../../utils/spawn.js", () => ({ spawnProcess: vi.fn() }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, readFile: vi.fn(actual.readFile) };
});

// The catalog pins real archives. Fixtures here are tiny fakes, so a spec is unpinned unless a test
// pins it (see the checksum tests below).
const pins = new Map<string, string>();
// Stand-in contents for a model that is pinned file by file.
const filePins = new Map<string, Record<string, Buffer>>();
vi.mock("./model-catalog.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./model-catalog.js")>();
  return {
    ...actual,
    getSherpaOnnxModelSpec: (id: Parameters<typeof actual.getSherpaOnnxModelSpec>[0]) => {
      const { sha256: _sha, ...spec } = actual.getSherpaOnnxModelSpec(id);
      const contents = filePins.get(id);
      if (contents && spec.pinnedFiles) {
        const files = Object.entries(contents).map(([name, data]) => ({
          name,
          sizeBytes: data.length,
          sha256: createHash("sha256").update(data).digest("hex"),
        }));
        return { ...spec, pinnedFiles: { ...spec.pinnedFiles, files } };
      }
      return pins.has(id) ? { ...spec, sha256: pins.get(id)! } : spec;
    },
  };
});

const temporaryDirectories: string[] = [];
afterEach(() => {
  pins.clear();
  filePins.clear();
  vi.restoreAllMocks();
  vi.mocked(spawnProcess).mockClear();
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function makeTmpDir(): string {
  const directory = mkdtempSync(path.join(tmpdir(), "paseo-speech-models-"));
  temporaryDirectories.push(directory);
  return directory;
}

const logger = pino({ level: "silent" });

describe("sherpa model downloader", () => {
  test("passes model paths as native tar argv without shell interpretation", async () => {
    const modelsDir = path.join(makeTmpDir(), "%PASEO_HOME% & models");
    const spec = getSherpaOnnxModelSpec("parakeet-tdt-110m-en-int8");
    const archivePath = path.join(
      modelsDir,
      ".downloads",
      path.basename(new URL(spec.archiveUrl).pathname),
    );
    mkdirSync(path.dirname(archivePath), { recursive: true });
    writeFileSync(archivePath, "cached archive fixture");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("unexpected network"));
    vi.mocked(spawnProcess).mockImplementationOnce(() => {
      const child = new EventEmitter();
      queueMicrotask(child.emit.bind(child, "exit", 1));
      return child as ChildProcess;
    });

    await expect(
      ensureSherpaOnnxModel({ modelsDir, modelId: "parakeet-tdt-110m-en-int8", logger }),
    ).rejects.toThrow("tar exited with code 1");
    expect(spawnProcess).toHaveBeenCalledWith(
      "tar",
      [
        "xf",
        archivePath,
        "-C",
        path.join(modelsDir, ".downloads", `${spec.extractedDir}.extracting`),
      ],
      {
        stdio: "inherit",
        shell: false,
        signal: undefined,
      },
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  test("getSherpaOnnxModelDir maps modelId to extractedDir", () => {
    const modelsDir = "/tmp/models";
    expect(getSherpaOnnxModelDir(modelsDir, "parakeet-tdt-0.6b-v2-int8")).toContain(
      "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8",
    );
    expect(getSherpaOnnxModelDir(modelsDir, "kokoro-en-v0_19")).toContain("kokoro-en-v0_19");
  });

  test("one-byte retained v2 model is denied without changing its files", async () => {
    const modelsDir = makeTmpDir();
    const modelDir = getSherpaOnnxModelDir(modelsDir, "parakeet-tdt-0.6b-v2-int8");

    mkdirSync(modelDir, { recursive: true });
    for (const name of getSherpaOnnxModelSpec("parakeet-tdt-0.6b-v2-int8").requiredFiles)
      writeFileSync(path.join(modelDir, name), "x");

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("unexpected network"));
    await expect(
      ensureSherpaOnnxModel({ modelsDir, modelId: "parakeet-tdt-0.6b-v2-int8", logger }),
    ).rejects.toThrow("LOCAL_STT_MODEL_INVALID");
    for (const name of getSherpaOnnxModelSpec("parakeet-tdt-0.6b-v2-int8").requiredFiles)
      expect(readFileSync(path.join(modelDir, name), "utf8")).toBe("x");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(spawnProcess).not.toHaveBeenCalled();
  });
  test("Kokoro refuses unknown source qualification before fetching or extracting", async () => {
    const ensureCleanKokoroModel = kokoro.ensureCleanKokoroModel;
    const source = JSON.parse(
      readFileSync(new URL("../kokoro/assets/model-source.json", import.meta.url), "utf8"),
    );
    source.qualification = "unknown";
    const ensureSpy = vi
      .spyOn(kokoro, "ensureCleanKokoroModel")
      .mockImplementationOnce((options) => ensureCleanKokoroModel({ ...options, source }));
    vi.mocked(spawnProcess).mockClear();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("unexpected network"));
    await expect(
      ensureSherpaOnnxModel({ modelsDir: makeTmpDir(), modelId: "kokoro-en-v0_19", logger }),
    ).rejects.toThrow("KOKORO_MODEL_SOURCE_UNQUALIFIED");
    expect(ensureSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(spawnProcess).not.toHaveBeenCalled();
  });
  test("valid legacy v3 files are reused without network or tar", async () => {
    vi.mocked(spawnProcess).mockClear();
    const modelsDir = makeTmpDir();
    const modelDir = getSherpaOnnxModelDir(modelsDir, "parakeet-tdt-0.6b-v3-int8");
    mkdirSync(modelDir, { recursive: true });
    for (const name of ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"])
      writeFileSync(path.join(modelDir, name), Buffer.from([0x3a, 1, 0]));
    writeFileSync(path.join(modelDir, "tokens.txt"), "a 0\n");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("unexpected network"));
    await expect(
      ensureSherpaOnnxModel({ modelsDir, modelId: "parakeet-tdt-0.6b-v3-int8", logger }),
    ).resolves.toBe(modelDir);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(spawnProcess).not.toHaveBeenCalled();
  });
  test("partial retained model directory is not overwritten by retry", async () => {
    const modelsDir = makeTmpDir();
    const modelDir = getSherpaOnnxModelDir(modelsDir, "parakeet-tdt-0.6b-v2-int8");
    mkdirSync(modelDir, { recursive: true });
    writeFileSync(path.join(modelDir, "encoder.int8.onnx"), "retained");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("unexpected network"));
    for (let retry = 0; retry < 2; retry++)
      await expect(
        ensureSherpaOnnxModel({ modelsDir, modelId: "parakeet-tdt-0.6b-v2-int8", logger }),
      ).rejects.toThrow("LOCAL_STT_MODEL_INVALID");
    expect(readFileSync(path.join(modelDir, "encoder.int8.onnx"), "utf8")).toBe("retained");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(spawnProcess).not.toHaveBeenCalled();
  });
});

test.each([0, 1])("publishes only admitted staged models (tar exit %i)", async (exitCode) => {
  const modelsDir = path.join(makeTmpDir(), "models");
  const modelId = "parakeet-tdt-110m-en-int8";
  const spec = getSherpaOnnxModelSpec(modelId);
  const archive = path.join(
    modelsDir,
    ".downloads",
    path.basename(new URL(spec.archiveUrl).pathname),
  );
  const finalDir = getSherpaOnnxModelDir(modelsDir, modelId);
  mkdirSync(path.dirname(archive), { recursive: true });
  writeFileSync(archive, "cached archive fixture");
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected network"));
  vi.mocked(spawnProcess).mockImplementationOnce((_command, args) => {
    const staging = args?.[3];
    if (!staging) throw new Error("Missing extraction destination");
    const extracted = path.join(staging, spec.extractedDir);
    mkdirSync(extracted, { recursive: true });
    for (const name of ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"])
      writeFileSync(path.join(extracted, name), Buffer.from([0x3a, 1, 0]));
    writeFileSync(path.join(extracted, "tokens.txt"), "a 0\n");
    expect(existsSync(finalDir)).toBe(false);
    const child = new EventEmitter();
    queueMicrotask(child.emit.bind(child, "exit", exitCode));
    return child as ChildProcess;
  });
  const operation = ensureSherpaOnnxModel({ modelsDir, modelId, logger });
  if (exitCode === 0) await expect(operation).resolves.toBe(finalDir);
  else await expect(operation).rejects.toThrow("tar exited with code 1");
  expect(existsSync(finalDir)).toBe(exitCode === 0);
  expect(existsSync(archive)).toBe(exitCode !== 0);
  expect(readdirSync(path.join(modelsDir, ".downloads"))).toEqual(
    exitCode === 0 ? [] : [path.basename(archive)],
  );
});

test("reports download bytes and the extraction phase without dropping payload", async () => {
  const modelsDir = makeTmpDir();
  const modelId = "parakeet-tdt-110m-en-int8";
  const spec = getSherpaOnnxModelSpec(modelId);
  const payload = Buffer.from("0123456789");
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(payload.subarray(0, 4));
          controller.enqueue(payload.subarray(4));
          controller.close();
        },
      }),
      { status: 200, headers: { "content-length": String(payload.length) } },
    ),
  );
  vi.mocked(spawnProcess).mockImplementationOnce((_command, args) => {
    const staging = args?.[3];
    const archiveArg = args?.[1];
    if (!staging || !archiveArg) throw new Error("Missing extraction arguments");
    // The counted stream must not drop payload: the archive handed to tar is byte-complete.
    expect(readFileSync(archiveArg, "utf8")).toBe(payload.toString());
    const extracted = path.join(staging, spec.extractedDir);
    mkdirSync(extracted, { recursive: true });
    for (const name of ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"])
      writeFileSync(path.join(extracted, name), Buffer.from([0x3a, 1, 0]));
    writeFileSync(path.join(extracted, "tokens.txt"), "a 0\n");
    const child = new EventEmitter();
    queueMicrotask(child.emit.bind(child, "exit", 0));
    return child as ChildProcess;
  });

  const progress: unknown[] = [];
  await expect(
    ensureSherpaOnnxModel({
      modelsDir,
      modelId,
      logger,
      onProgress: (update) => progress.push(update),
    }),
  ).resolves.toBe(getSherpaOnnxModelDir(modelsDir, modelId));

  expect(progress).toEqual([
    { phase: "downloading", receivedBytes: 4, totalBytes: payload.length },
    { phase: "downloading", receivedBytes: payload.length, totalBytes: payload.length },
    { phase: "extracting" },
  ]);
});

test.each([
  ["whisper-base", ["base-encoder.int8.onnx", "base-decoder.int8.onnx", "base-tokens.txt"]],
  ["dolphin-base-int8", ["model.int8.onnx", "tokens.txt"]],
] as const)("publishes a verified engine-family model (%s)", async (modelId, files) => {
  const modelsDir = path.join(makeTmpDir(), "models");
  const spec = getSherpaOnnxModelSpec(modelId);
  const archive = path.join(
    modelsDir,
    ".downloads",
    path.basename(new URL(spec.archiveUrl).pathname),
  );
  const finalDir = getSherpaOnnxModelDir(modelsDir, modelId);
  mkdirSync(path.dirname(archive), { recursive: true });
  writeFileSync(archive, "cached archive fixture");
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected network"));
  vi.mocked(spawnProcess).mockImplementationOnce((_command, args) => {
    const staging = args?.[3];
    if (!staging) throw new Error("Missing extraction destination");
    const extracted = path.join(staging, spec.extractedDir);
    mkdirSync(extracted, { recursive: true });
    for (const name of files) writeFileSync(path.join(extracted, name), "model");
    const child = new EventEmitter();
    queueMicrotask(child.emit.bind(child, "exit", 0));
    return child as ChildProcess;
  });

  await expect(ensureSherpaOnnxModel({ modelsDir, modelId, logger })).resolves.toBe(finalDir);
  for (const name of files) expect(readFileSync(path.join(finalDir, name), "utf8")).toBe("model");
  expect(existsSync(archive)).toBe(false);
});

test("refuses an engine-family extraction with a missing required file", async () => {
  const modelsDir = path.join(makeTmpDir(), "models");
  const modelId = "whisper-base";
  const spec = getSherpaOnnxModelSpec(modelId);
  const archive = path.join(
    modelsDir,
    ".downloads",
    path.basename(new URL(spec.archiveUrl).pathname),
  );
  const finalDir = getSherpaOnnxModelDir(modelsDir, modelId);
  mkdirSync(path.dirname(archive), { recursive: true });
  writeFileSync(archive, "cached archive fixture");
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected network"));
  vi.mocked(spawnProcess).mockImplementationOnce((_command, args) => {
    const staging = args?.[3];
    if (!staging) throw new Error("Missing extraction destination");
    const extracted = path.join(staging, spec.extractedDir);
    mkdirSync(extracted, { recursive: true });
    writeFileSync(path.join(extracted, "base-encoder.int8.onnx"), "model");
    writeFileSync(path.join(extracted, "base-tokens.txt"), "a 0\n");
    const child = new EventEmitter();
    queueMicrotask(child.emit.bind(child, "exit", 0));
    return child as ChildProcess;
  });

  await expect(ensureSherpaOnnxModel({ modelsDir, modelId, logger })).rejects.toThrow(
    "LOCAL_STT_MODEL_INVALID",
  );
  expect(existsSync(finalDir)).toBe(false);
});

test("a downloaded archive that does not match its pinned SHA-256 is never published", async () => {
  const modelsDir = makeTmpDir();
  const modelId = "parakeet-tdt-110m-en-int8";
  pins.set(modelId, "0".repeat(64));
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(Buffer.from("not the pinned archive"), { status: 200 }),
  );
  await expect(ensureSherpaOnnxModel({ modelsDir, modelId, logger })).rejects.toThrow(
    "SPEECH_MODEL_CHECKSUM_MISMATCH",
  );
  expect(spawnProcess).not.toHaveBeenCalled();
  expect(readdirSync(path.join(modelsDir, ".downloads"))).toEqual([]);
});

test("a download that matches its pinned SHA-256 reaches extraction", async () => {
  const modelsDir = makeTmpDir();
  const modelId = "parakeet-tdt-110m-en-int8";
  const payload = Buffer.from("the pinned archive");
  pins.set(modelId, createHash("sha256").update(payload).digest("hex"));
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(payload, { status: 200 }));
  vi.mocked(spawnProcess).mockImplementationOnce(() => {
    const child = new EventEmitter();
    queueMicrotask(child.emit.bind(child, "exit", 1));
    return child as ChildProcess;
  });
  await expect(ensureSherpaOnnxModel({ modelsDir, modelId, logger })).rejects.toThrow(
    "tar exited with code 1",
  );
  expect(spawnProcess).toHaveBeenCalledTimes(1);
});

test("a cached archive that does not match its pinned SHA-256 is discarded, not extracted", async () => {
  const modelsDir = makeTmpDir();
  const modelId = "whisper-base";
  pins.set(modelId, "0".repeat(64));
  const spec = getSherpaOnnxModelSpec(modelId);
  const archive = path.join(
    modelsDir,
    ".downloads",
    path.basename(new URL(spec.archiveUrl).pathname),
  );
  mkdirSync(path.dirname(archive), { recursive: true });
  writeFileSync(archive, "cached archive fixture");
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected network"));
  await expect(ensureSherpaOnnxModel({ modelsDir, modelId, logger })).rejects.toThrow(
    "SPEECH_MODEL_CHECKSUM_MISMATCH",
  );
  expect(existsSync(archive)).toBe(false);
  expect(spawnProcess).not.toHaveBeenCalled();
  expect(fetchSpy).not.toHaveBeenCalled();
});

const V3 = "parakeet-tdt-0.6b-v3-int8";
const V3_FILES: Record<string, Buffer> = {
  "encoder.int8.onnx": Buffer.from([0x3a, 1, 0]),
  "decoder.int8.onnx": Buffer.from([0x3a, 1, 1]),
  "joiner.int8.onnx": Buffer.from([0x3a, 1, 2]),
  "tokens.txt": Buffer.from("a 0\n"),
};

/** Answers each file request from `files`, keyed by the last part of the URL. */
function serve(files: Record<string, Buffer>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const data = files[String(input).split("/").at(-1)!];
    return data ? new Response(data) : new Response(null, { status: 404 });
  });
}

function writeFiles(directory: string, files: Record<string, Buffer | string>) {
  mkdirSync(directory, { recursive: true });
  for (const [name, data] of Object.entries(files)) writeFileSync(path.join(directory, name), data);
}

function keptDirectories(modelsDir: string) {
  return readdirSync(modelsDir).filter((name) => name.includes(".kept-"));
}

test("fetches a pinned model file by file from one publisher revision", async () => {
  const modelsDir = makeTmpDir();
  filePins.set(V3, V3_FILES);
  const fetchSpy = serve(V3_FILES);
  const progress: unknown[] = [];

  const modelDir = await ensureSherpaOnnxModel({
    modelsDir,
    modelId: V3,
    logger,
    onProgress: (update) => progress.push(update),
  });

  const urls = fetchSpy.mock.calls.map(([input]) => String(input));
  expect(urls).toHaveLength(4);
  for (const url of urls)
    expect(url).toMatch(/^https:\/\/huggingface\.co\/csukuangfj\/[^/]+\/resolve\/[0-9a-f]{40}\//);
  for (const [name, data] of Object.entries(V3_FILES))
    expect(readFileSync(path.join(modelDir, name))).toEqual(data);
  expect(progress.at(-1)).toEqual({ phase: "downloading", receivedBytes: 13, totalBytes: 13 });
  expect(spawnProcess).not.toHaveBeenCalled();
});

test("a pinned file that does not match is never published, and a retry fetches only it", async () => {
  const modelsDir = makeTmpDir();
  filePins.set(V3, V3_FILES);
  serve({ ...V3_FILES, "joiner.int8.onnx": Buffer.from([0x3a, 1, 9]) });

  await expect(ensureSherpaOnnxModel({ modelsDir, modelId: V3, logger })).rejects.toThrow(
    "SPEECH_MODEL_CHECKSUM_MISMATCH",
  );
  expect(existsSync(getSherpaOnnxModelDir(modelsDir, V3))).toBe(false);

  vi.restoreAllMocks();
  const retry = serve(V3_FILES);
  await ensureSherpaOnnxModel({ modelsDir, modelId: V3, logger });
  expect(retry.mock.calls.map(([input]) => String(input).split("/").at(-1))).toEqual([
    "joiner.int8.onnx",
    "tokens.txt",
  ]);
});

test("replaces installed files that fail verification only when asked, and keeps them", async () => {
  const modelsDir = makeTmpDir();
  const modelDir = getSherpaOnnxModelDir(modelsDir, V3);
  writeFiles(modelDir, { "encoder.int8.onnx": "older copy", "notes.txt": "mine" });
  filePins.set(V3, V3_FILES);
  const fetchSpy = serve(V3_FILES);

  await expect(ensureSherpaOnnxModel({ modelsDir, modelId: V3, logger })).rejects.toThrow(
    "LOCAL_STT_MODEL_INVALID",
  );
  expect(fetchSpy).not.toHaveBeenCalled();

  await ensureSherpaOnnxModel({ modelsDir, modelId: V3, logger, replaceRetained: true });

  expect(readFileSync(path.join(modelDir, "encoder.int8.onnx"))).toEqual(
    V3_FILES["encoder.int8.onnx"],
  );
  const [kept] = keptDirectories(modelsDir);
  expect(readFileSync(path.join(modelsDir, kept, "encoder.int8.onnx"), "utf8")).toBe("older copy");
  expect(readFileSync(path.join(modelsDir, kept, "notes.txt"), "utf8")).toBe("mine");
});

test("a replacement that fails verification leaves the installed files where they are", async () => {
  const modelsDir = makeTmpDir();
  const modelId = "parakeet-tdt-0.6b-v2-int8";
  const modelDir = getSherpaOnnxModelDir(modelsDir, modelId);
  writeFiles(modelDir, { "encoder.int8.onnx": "older copy" });
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("not the model"));

  await expect(
    ensureSherpaOnnxModel({ modelsDir, modelId, logger, replaceRetained: true }),
  ).rejects.toThrow("SPEECH_MODEL_CHECKSUM_MISMATCH");

  expect(readFileSync(path.join(modelDir, "encoder.int8.onnx"), "utf8")).toBe("older copy");
  expect(keptDirectories(modelsDir)).toEqual([]);
});

test("asking to replace a model that verifies changes nothing", async () => {
  const modelsDir = makeTmpDir();
  writeFiles(getSherpaOnnxModelDir(modelsDir, V3), V3_FILES);
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected network"));

  await ensureSherpaOnnxModel({ modelsDir, modelId: V3, logger, replaceRetained: true });

  expect(fetchSpy).not.toHaveBeenCalled();
  expect(keptDirectories(modelsDir)).toEqual([]);
});

test("an archive left by an earlier version does not block the download and is kept", async () => {
  const modelsDir = makeTmpDir();
  const archive = path.join(
    modelsDir,
    ".downloads",
    "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2",
  );
  mkdirSync(path.dirname(archive), { recursive: true });
  writeFileSync(archive, "older archive");
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("x"));

  await expect(
    ensureSherpaOnnxModel({ modelsDir, modelId: "parakeet-tdt-0.6b-v2-int8", logger }),
  ).rejects.toThrow("SPEECH_MODEL_CHECKSUM_MISMATCH");

  expect(fetchSpy).toHaveBeenCalled();
  expect(readFileSync(archive, "utf8")).toBe("older archive");
});
