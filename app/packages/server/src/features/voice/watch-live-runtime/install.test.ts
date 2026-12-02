import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  WATCH_LIVE_RUNTIME_RELEASES,
  WatchLiveRuntimeError,
  installWatchLiveRuntime,
  removeWatchLiveRuntime,
  watchLiveRuntimeDir,
  watchLiveRuntimeInstallable,
  watchLiveRuntimeStatus,
  type WatchLiveRuntimeRelease,
} from "./index.js";

const PLATFORM = "test-x64";
const BASE =
  "https://github.com/AmbleCode/amble-watch-live-runtime/releases/download/v1.0.0/";
let modelsDir: string;

const sha = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");

async function packageBytes(platform = PLATFORM, name = "amble-watch-live-runtime") {
  const zip = new JSZip();
  zip.file(
    "amble-watch-live-runtime/manifest.json",
    JSON.stringify({ schemaVersion: 1, name, platform }),
  );
  zip.file("amble-watch-live-runtime/server.js", "// runtime");
  return zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
}

function releaseFor(bytes: Buffer): WatchLiveRuntimeRelease {
  return {
    platform: PLATFORM,
    version: "1.0.0",
    url: `${BASE}amble-watch-live-runtime-${PLATFORM}-1.0.0.zip`,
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
  modelsDir = await mkdtemp(path.join(tmpdir(), "amble-watch-runtime-"));
});
afterEach(() => rm(modelsDir, { recursive: true, force: true }));

describe("watch live voice runtime", () => {
  it("is absent and unavailable until a release is published", async () => {
    expect(Object.keys(WATCH_LIVE_RUNTIME_RELEASES)).toEqual([]);
    expect(watchLiveRuntimeInstallable("win32-x64")).toBe(false);
    expect(await watchLiveRuntimeStatus(modelsDir)).toEqual({ status: "absent" });
    await expect(
      installWatchLiveRuntime({ modelsDir, ownerOptIn: true, platform: PLATFORM }),
    ).rejects.toMatchObject({ code: "WATCH_LIVE_RUNTIME_UNAVAILABLE" });
  });

  it("refuses an install without an explicit owner opt-in", async () => {
    const bytes = await packageBytes();
    const release = releaseFor(bytes);
    await expect(
      installWatchLiveRuntime({
        modelsDir,
        ownerOptIn: false,
        platform: PLATFORM,
        releases: { [PLATFORM]: release },
        fetcher: fetcherFor(release.url, bytes),
      }),
    ).rejects.toMatchObject({ code: "WATCH_LIVE_RUNTIME_OWNER_OPT_IN_REQUIRED" });
    expect(await watchLiveRuntimeStatus(modelsDir)).toEqual({ status: "absent" });
  });

  it("installs a verified, pinned package and records the opt-in", async () => {
    const bytes = await packageBytes();
    const release = releaseFor(bytes);
    await installWatchLiveRuntime({
      modelsDir,
      ownerOptIn: true,
      platform: PLATFORM,
      releases: { [PLATFORM]: release },
      fetcher: fetcherFor(release.url, bytes),
    });
    const status = await watchLiveRuntimeStatus(modelsDir);
    expect(status.status).toBe("ready");
    if (status.status !== "ready") throw new Error("not ready");
    expect(status.state).toMatchObject({
      version: "1.0.0",
      platform: PLATFORM,
      sha256: release.sha256,
      ownerOptIn: true,
    });
    expect(watchLiveRuntimeDir(modelsDir)).toContain("watch-live-runtime");
  });

  it("denies a download that does not match the pinned checksum", async () => {
    const bytes = await packageBytes();
    const other = await packageBytes(PLATFORM, "something-else");
    const release = releaseFor(bytes);
    await expect(
      installWatchLiveRuntime({
        modelsDir,
        ownerOptIn: true,
        platform: PLATFORM,
        releases: { [PLATFORM]: release },
        fetcher: fetcherFor(release.url, other),
      }),
    ).rejects.toBeInstanceOf(WatchLiveRuntimeError);
    expect(await watchLiveRuntimeStatus(modelsDir)).toEqual({ status: "absent" });
  });

  it("refuses a package with the wrong manifest and installs nothing", async () => {
    const bytes = await packageBytes(PLATFORM, "some-other-runtime");
    const release = releaseFor(bytes);
    await expect(
      installWatchLiveRuntime({
        modelsDir,
        ownerOptIn: true,
        platform: PLATFORM,
        releases: { [PLATFORM]: release },
        fetcher: fetcherFor(release.url, bytes),
      }),
    ).rejects.toMatchObject({ code: "WATCH_LIVE_RUNTIME_PACKAGE" });
    expect(await watchLiveRuntimeStatus(modelsDir)).toEqual({ status: "absent" });
  });

  it("refuses a release that is not an asset of the runtime repository", async () => {
    const bytes = await packageBytes();
    const release = {
      ...releaseFor(bytes),
      url: `https://example.com/amble-watch-live-runtime-${PLATFORM}-1.0.0.zip`,
    };
    await expect(
      installWatchLiveRuntime({
        modelsDir,
        ownerOptIn: true,
        platform: PLATFORM,
        releases: { [PLATFORM]: release },
        fetcher: fetcherFor(release.url, bytes),
      }),
    ).rejects.toMatchObject({ code: "WATCH_LIVE_RUNTIME_UNAVAILABLE" });
  });

  it("removes the runtime", async () => {
    const bytes = await packageBytes();
    const release = releaseFor(bytes);
    await installWatchLiveRuntime({
      modelsDir,
      ownerOptIn: true,
      platform: PLATFORM,
      releases: { [PLATFORM]: release },
      fetcher: fetcherFor(release.url, bytes),
    });
    await removeWatchLiveRuntime(modelsDir);
    expect(await watchLiveRuntimeStatus(modelsDir)).toEqual({ status: "absent" });
  });
});
