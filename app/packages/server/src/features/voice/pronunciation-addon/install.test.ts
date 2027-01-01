import { createHash } from "node:crypto";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolvePronunciationAddon } from "../../../server/speech/providers/local/kokoro/pronunciation-addon.js";
import {
  PRONUNCIATION_ADDON_RELEASES,
  PronunciationAddonError,
  installPronunciationAddon,
  pronunciationAddonInstallable,
  removePronunciationAddon,
  type PronunciationAddonRelease,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const PLATFORM = "test-x64";
const BASE = "https://github.com/AmbleCode/amble-espeak-ng-addon/releases/download/v1.52.0-1/";
let modelsDir: string;

const sha = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");

async function packageBytes(exe = "exe"): Promise<Buffer> {
  const zip = new JSZip();
  const manifest = {
    schemaVersion: 1,
    platform: PLATFORM,
    license: "GPL-3.0-or-later",
    executable: "espeak-ng",
    dataDir: ".",
    files: [
      { path: "espeak-ng", sha256: sha("exe"), bytes: 3 },
      { path: "espeak-ng-data/phontab", sha256: sha("tab"), bytes: 3 },
    ],
  };
  zip.file("espeak-ng/manifest.json", JSON.stringify(manifest));
  zip.file("espeak-ng/espeak-ng", exe);
  zip.file("espeak-ng/espeak-ng-data/phontab", "tab");
  return zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
}

function releaseFor(bytes: Buffer): PronunciationAddonRelease {
  return {
    platform: PLATFORM,
    version: "1.52.0-1",
    url: `${BASE}amble-espeak-ng-${PLATFORM}-1.52.0-1.zip`,
    sha256: sha(bytes),
    bytes: bytes.length,
  };
}

function fetcherFor(url: string, bytes: Buffer): typeof fetch {
  return (async () => {
    const response = new Response(bytes, { status: 200 });
    Object.defineProperty(response, "url", { value: url });
    return response;
  }) as typeof fetch;
}

beforeEach(async () => {
  modelsDir = await createTempDir("amble-pron-install-", { cleanup: "manual" });
});
afterEach(() => removeTempDir(modelsDir));

describe("pronunciation add-on install", () => {
  it("offers the published package on Windows x64 only", async () => {
    expect(Object.keys(PRONUNCIATION_ADDON_RELEASES)).toEqual(["win32-x64"]);
    expect(pronunciationAddonInstallable("win32-x64")).toBe(true);
    expect(pronunciationAddonInstallable("darwin-arm64")).toBe(false);
    await expect(
      installPronunciationAddon({ modelsDir, platform: "darwin-arm64" }),
    ).rejects.toMatchObject({ code: "PRONUNCIATION_ADDON_UNAVAILABLE" });
  });

  it("installs a verified package and the host then accepts it", async () => {
    const bytes = await packageBytes();
    const release = releaseFor(bytes);
    await installPronunciationAddon({
      modelsDir,
      platform: PLATFORM,
      releases: { [PLATFORM]: release },
      fetcher: fetcherFor(release.url, bytes),
    });
    expect((await resolvePronunciationAddon(modelsDir, PLATFORM)).status).toBe("ready");
    expect(await readdir(path.join(modelsDir, "pronunciation"))).toEqual(["espeak-ng"]);
  });

  it("denies a download that does not match the pinned checksum and installs nothing", async () => {
    const bytes = await packageBytes();
    const other = await packageBytes("xxx");
    const release = releaseFor(bytes);
    await expect(
      installPronunciationAddon({
        modelsDir,
        platform: PLATFORM,
        releases: { [PLATFORM]: release },
        fetcher: fetcherFor(release.url, other),
      }),
    ).rejects.toBeInstanceOf(PronunciationAddonError);
    expect((await resolvePronunciationAddon(modelsDir, PLATFORM)).status).toBe("absent");
  });

  it("keeps the current add-on when a new package fails its manifest", async () => {
    const good = await packageBytes();
    const goodRelease = releaseFor(good);
    await installPronunciationAddon({
      modelsDir,
      platform: PLATFORM,
      releases: { [PLATFORM]: goodRelease },
      fetcher: fetcherFor(goodRelease.url, good),
    });
    // The archive matches its pin, but its program differs from the manifest.
    const bad = await packageBytes("bad");
    const badRelease = releaseFor(bad);
    await expect(
      installPronunciationAddon({
        modelsDir,
        platform: PLATFORM,
        releases: { [PLATFORM]: badRelease },
        fetcher: fetcherFor(badRelease.url, bad),
      }),
    ).rejects.toMatchObject({ code: "PRONUNCIATION_ADDON_PACKAGE" });
    expect((await resolvePronunciationAddon(modelsDir, PLATFORM)).status).toBe("ready");
  });

  it("refuses a release that is not an asset of the add-on repository", async () => {
    const bytes = await packageBytes();
    const release = {
      ...releaseFor(bytes),
      url: `https://example.com/amble-espeak-ng-${PLATFORM}-1.52.0-1.zip`,
    };
    await expect(
      installPronunciationAddon({
        modelsDir,
        platform: PLATFORM,
        releases: { [PLATFORM]: release },
        fetcher: fetcherFor(release.url, bytes),
      }),
    ).rejects.toMatchObject({ code: "PRONUNCIATION_ADDON_UNAVAILABLE" });
  });

  it("removes the add-on", async () => {
    await mkdir(path.join(modelsDir, "pronunciation", "espeak-ng"), { recursive: true });
    await writeFile(path.join(modelsDir, "pronunciation", "espeak-ng", "x"), "x");
    await removePronunciationAddon(modelsDir);
    expect((await resolvePronunciationAddon(modelsDir, PLATFORM)).status).toBe("absent");
  });
});
