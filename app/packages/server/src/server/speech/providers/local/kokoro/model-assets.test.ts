import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdir, readFile, readdir, rename, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  assertCleanKokoroModel,
  ensureCleanKokoroModel,
  type KokoroSource,
} from "./model-assets.js";
import { createTempDir, removeTempDir } from "../../../../../test-utils/temp-dir.js";

const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const directory of directories.splice(0)) await removeTempDir(directory);
});

async function fixture() {
  const modelsDir = await createTempDir("amble-kokoro-fixture-", { cleanup: "manual" });
  directories.push(modelsDir);
  const legacy = path.join(modelsDir, "kokoro-en-v0_19");
  await mkdir(legacy);
  // Test-only source records bind these toy bytes; no inference/model acceptance is claimed.
  const files = ["model.onnx", "voices.bin", "tokens.txt", "LICENSE"];
  const records: KokoroSource["files"] = [];
  for (const name of files) {
    const bytes = Buffer.from(`fixture ${name}`);
    await writeFile(path.join(legacy, name), bytes);
    records.push({
      name,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  const source: KokoroSource = {
    schemaVersion: 1,
    modelId: "kokoro-en-v0_19",
    qualification: "qualified",
    archiveUrl: "https://example.invalid/test-only",
    archiveSha256: createHash("sha256").update("test-only archive").digest("hex"),
    files: records,
  };
  return { modelsDir, legacy, source };
}

describe("clean Kokoro model installation", () => {
  it("reuses only pinned useful legacy members without network or deleting old data", async () => {
    const { modelsDir, legacy, source } = await fixture();
    await mkdir(path.join(legacy, "espeak-ng-data"));
    await writeFile(path.join(legacy, "espeak-ng-data", "owner-data"), "preserve");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("unexpected network"));
    const clean = await ensureCleanKokoroModel({ modelsDir, source });
    expect(await readdir(clean)).toEqual(
      expect.arrayContaining([
        "model.onnx",
        "voices.bin",
        "tokens.txt",
        "LICENSE",
        "component-manifest.json",
      ]),
    );
    expect((await readdir(clean)).length).toBe(5);
    expect(await readFile(path.join(legacy, "espeak-ng-data", "owner-data"), "utf8")).toBe(
      "preserve",
    );
    await assertCleanKokoroModel(clean, source);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await ensureCleanKokoroModel({ modelsDir, source })).toBe(clean);
  });
  it("prepares at the current directory and moves a pre-rename amble-runtime-v1 model there without downloading", async () => {
    const { modelsDir, legacy, source } = await fixture();
    const clean = await ensureCleanKokoroModel({ modelsDir, source });
    expect(path.basename(clean)).toBe("amble-runtime-v1");
    // Pre-rename layout: the same clean model under the old directory and nothing at the new one.
    const preRename = path.join(legacy, "amble-runtime-v1");
    await rename(clean, preRename);
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("unexpected network"));
    expect(await ensureCleanKokoroModel({ modelsDir, source })).toBe(clean);
    expect(await readdir(legacy)).not.toContain("amble-runtime-v1");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("rejects changed members and additional eSpeak data", async () => {
    const { modelsDir, source } = await fixture();
    const clean = await ensureCleanKokoroModel({ modelsDir, source });
    await mkdir(path.join(clean, "espeak-ng-data"));
    await expect(assertCleanKokoroModel(clean, source)).rejects.toThrow(
      "KOKORO_MODEL_UNEXPECTED_MEMBER",
    );
    await writeFile(path.join(clean, "tokens.txt"), "wrong tokens");
    await expect(assertCleanKokoroModel(clean, source)).rejects.toThrow(
      "KOKORO_MODEL_MEMBER_UNQUALIFIED",
    );
    await expect(ensureCleanKokoroModel({ modelsDir, source })).rejects.toThrow(
      "KOKORO_MODEL_DESTINATION_EXISTS",
    );
  });
  it("rejects linked roots before writing", async () => {
    const { modelsDir, source } = await fixture();
    const link = `${modelsDir}-link`;
    directories.push(link);
    await symlink(modelsDir, link, process.platform === "win32" ? "junction" : "dir");
    await expect(ensureCleanKokoroModel({ modelsDir: link, source })).rejects.toThrow(
      "KOKORO_MODEL_PATH_LINKED",
    );
  });
  it("rejects unknown qualification and cancellation before creating a clean runtime", async () => {
    const { modelsDir, legacy, source } = await fixture();
    const before = await readdir(legacy);
    await expect(
      ensureCleanKokoroModel({ modelsDir, source: { ...source, qualification: "pending" } }),
    ).rejects.toThrow("KOKORO_MODEL_SOURCE_UNQUALIFIED");
    const controller = new AbortController();
    controller.abort();
    await expect(
      ensureCleanKokoroModel({ modelsDir, source, signal: controller.signal }),
    ).rejects.toThrow();
    expect(await readdir(legacy)).toEqual(before);
  });
});
