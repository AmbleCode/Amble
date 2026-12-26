import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LocalSpeechModelLibrary } from "./model-library.js";
import { getLocalSpeechModelDir, listLocalSpeechModels } from "./models.js";
import {
  ensureSherpaOnnxModel,
  type SherpaOnnxModelInstallProgress,
} from "./sherpa/model-downloader.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

vi.mock("./sherpa/model-downloader.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./sherpa/model-downloader.js")>();
  return { ...actual, ensureSherpaOnnxModel: vi.fn() };
});

describe("LocalSpeechModelLibrary", () => {
  let dir: string;
  let library: LocalSpeechModelLibrary;

  beforeEach(async () => {
    dir = await createTempDir("amble-speech-models-", { cleanup: "manual" });
    library = new LocalSpeechModelLibrary(dir, pino({ level: "silent" }));
  });

  afterEach(async () => {
    await library.stop();
    await removeTempDir(dir);
  });

  it("lists only the admitted catalog models and downloads none by itself", async () => {
    const entries = await library.list();
    expect(entries.map((entry) => entry.spec.id).sort()).toEqual(
      listLocalSpeechModels()
        .map((spec) => spec.id)
        .sort(),
    );
    expect(entries.length).toBeGreaterThanOrEqual(3);
    expect(entries.every((entry) => entry.state.status === "not_installed")).toBe(true);
    expect(await readdir(dir)).toEqual([]);
  });

  it("does not treat an unverified directory as installed", async () => {
    const modelDir = getLocalSpeechModelDir(dir, "parakeet-tdt-0.6b-v2-int8");
    await mkdir(modelDir, { recursive: true });
    await writeFile(path.join(modelDir, "tokens.txt"), "x");
    const entry = (await library.list()).find((e) => e.spec.id === "parakeet-tdt-0.6b-v2-int8");
    expect(entry?.state.status).toBe("failed");
  });

  it("offers to replace files that fail verification, and only replaces when asked", async () => {
    const modelId = "parakeet-tdt-0.6b-v2-int8";
    const modelDir = getLocalSpeechModelDir(dir, modelId);
    await mkdir(modelDir, { recursive: true });
    await writeFile(path.join(modelDir, "tokens.txt"), "x");
    const entry = (await library.list()).find((e) => e.spec.id === modelId);
    expect(entry?.state).toMatchObject({ status: "failed", replaceable: true });

    vi.mocked(ensureSherpaOnnxModel).mockReset();
    vi.mocked(ensureSherpaOnnxModel).mockRejectedValueOnce(new Error("offline"));
    await expect(library.download(modelId, { replaceRetained: true })).rejects.toThrow("offline");
    expect(vi.mocked(ensureSherpaOnnxModel).mock.calls[0]?.[0].replaceRetained).toBe(true);
    const after = (await library.list()).find((e) => e.spec.id === modelId);
    expect(after?.state).toEqual({ status: "failed", error: "offline", replaceable: true });
  });

  it("deletes only the named model directory and tolerates an absent one", async () => {
    const modelDir = getLocalSpeechModelDir(dir, "parakeet-tdt-0.6b-v3-int8");
    await mkdir(modelDir, { recursive: true });
    await writeFile(path.join(modelDir, "tokens.txt"), "x");
    const other = path.join(dir, "unrelated.txt");
    await writeFile(other, "keep");

    await library.delete("parakeet-tdt-0.6b-v3-int8");
    await expect(stat(modelDir)).rejects.toMatchObject({ code: "ENOENT" });
    expect((await stat(other)).isFile()).toBe(true);
    await expect(library.delete("parakeet-tdt-0.6b-v3-int8")).resolves.toBeUndefined();
  });

  it("reports download bytes and the extracting phase through list", async () => {
    const modelId = "parakeet-tdt-0.6b-v2-int8";
    let finish!: (value: string) => void;
    let progress!: (update: SherpaOnnxModelInstallProgress) => void;
    vi.mocked(ensureSherpaOnnxModel).mockImplementationOnce((options) => {
      progress = options.onProgress!;
      return new Promise<string>((resolve) => {
        finish = resolve;
      });
    });

    const download = library.download(modelId);
    progress({ phase: "downloading", receivedBytes: 40, totalBytes: 100 });
    const downloading = (await library.list()).find((entry) => entry.spec.id === modelId);
    expect(downloading?.state).toEqual({
      status: "downloading",
      receivedBytes: 40,
      totalBytes: 100,
    });

    progress({ phase: "extracting" });
    const extracting = (await library.list()).find((entry) => entry.spec.id === modelId);
    expect(extracting?.state).toEqual({ status: "extracting" });

    finish(getLocalSpeechModelDir(dir, modelId));
    await download;
    const settled = (await library.list()).find((entry) => entry.spec.id === modelId);
    expect(settled?.state.status).toBe("not_installed");
  });
});
