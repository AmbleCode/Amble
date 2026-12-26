import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pronunciationAddonDir, resolvePronunciationAddon } from "./pronunciation-addon.js";
import { createTempDir, removeTempDir } from "../../../../../test-utils/temp-dir.js";

const PLATFORM = "test-x64";
let modelsDir: string;

function sha(bytes: string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function install(overrides: Record<string, unknown> = {}, exeBytes = "exe") {
  const root = pronunciationAddonDir(modelsDir);
  await mkdir(path.join(root, "espeak-ng-data"), { recursive: true });
  await writeFile(path.join(root, "espeak-ng"), exeBytes);
  await writeFile(path.join(root, "espeak-ng-data", "phontab"), "tab");
  await writeFile(
    path.join(root, "manifest.json"),
    JSON.stringify({
      schemaVersion: 1,
      platform: PLATFORM,
      license: "GPL-3.0-or-later",
      executable: "espeak-ng",
      dataDir: ".",
      files: [
        { path: "espeak-ng", sha256: sha("exe"), bytes: 3 },
        { path: "espeak-ng-data/phontab", sha256: sha("tab"), bytes: 3 },
      ],
      ...overrides,
    }),
  );
  return root;
}

beforeEach(async () => {
  modelsDir = await createTempDir("amble-pron-", { cleanup: "manual" });
});
afterEach(() => removeTempDir(modelsDir));

describe("pronunciation add-on", () => {
  it("is absent until installed", async () => {
    expect(await resolvePronunciationAddon(modelsDir, PLATFORM)).toEqual({ status: "absent" });
  });

  it("is ready only when every file matches the manifest", async () => {
    const root = await install();
    expect(await resolvePronunciationAddon(modelsDir, PLATFORM)).toEqual({
      status: "ready",
      files: {
        executable: path.join(root, "espeak-ng"),
        dataDir: root,
      },
    });
  });

  it("denies a changed program", async () => {
    await install({}, "bad");
    expect((await resolvePronunciationAddon(modelsDir, PLATFORM)).status).toBe("invalid");
  });

  it("denies a changed data file", async () => {
    const root = await install();
    await writeFile(path.join(root, "espeak-ng-data", "phontab"), "xyz");
    expect((await resolvePronunciationAddon(modelsDir, PLATFORM)).status).toBe("invalid");
  });

  it("denies a build for another platform, a missing licence record and unsafe paths", async () => {
    await install({ platform: "other-arm64" });
    expect(await resolvePronunciationAddon(modelsDir, PLATFORM)).toMatchObject({
      status: "invalid",
      reason: "built for another platform",
    });
    await install({ license: "MIT" });
    expect((await resolvePronunciationAddon(modelsDir, PLATFORM)).status).toBe("invalid");
    await install({ executable: "../outside" });
    expect((await resolvePronunciationAddon(modelsDir, PLATFORM)).status).toBe("invalid");
  });

  it("denies a missing manifest", async () => {
    await mkdir(pronunciationAddonDir(modelsDir), { recursive: true });
    expect(await resolvePronunciationAddon(modelsDir, PLATFORM)).toMatchObject({
      status: "invalid",
      reason: "manifest is missing",
    });
  });
});
