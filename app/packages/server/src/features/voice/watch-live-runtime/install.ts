import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  downloadVerifiedToFile,
  extractVerifiedArchive,
  ToolRuntimeError,
} from "../../agent-tools/tool-runtime/index.js";

/**
 * Optional host component for watch live calls. It is absent by default: no release is
 * published, no client supplies a URL, and an install requires an explicit Owner opt-in.
 * A release entry is pinned by SHA-256 and byte count and is fetched by the existing verified
 * download/extract owner.
 */
const RELEASE_BASE = "https://github.com/AmbleCode/amble-watch-live-runtime/releases/download/";
const SHA256 = /^[a-f0-9]{64}$/u;
const MAX_ARCHIVE_BYTES = 60 * 1024 * 1024;
const MAX_ENTRIES = 1_000;
const MAX_EXPANDED_BYTES = 120 * 1024 * 1024;

export interface WatchLiveRuntimeRelease {
  /** `<os>-<arch>`, as `process.platform` and `process.arch`. */
  platform: string;
  version: string;
  url: string;
  sha256: string;
  bytes: number;
}

/** Empty until a runtime is built, reviewed and published. An empty map means unavailable. */
export const WATCH_LIVE_RUNTIME_RELEASES: Readonly<Record<string, WatchLiveRuntimeRelease>> = {};

export type WatchLiveRuntimeFailure =
  | "WATCH_LIVE_RUNTIME_OWNER_OPT_IN_REQUIRED"
  | "WATCH_LIVE_RUNTIME_UNAVAILABLE"
  | "WATCH_LIVE_RUNTIME_DOWNLOAD"
  | "WATCH_LIVE_RUNTIME_CHECKSUM"
  | "WATCH_LIVE_RUNTIME_PACKAGE";

const MESSAGES: Record<WatchLiveRuntimeFailure, string> = {
  WATCH_LIVE_RUNTIME_OWNER_OPT_IN_REQUIRED:
    "The watch voice runtime installs only after an explicit owner opt-in.",
  WATCH_LIVE_RUNTIME_UNAVAILABLE: "The watch voice runtime is not available for this computer yet.",
  WATCH_LIVE_RUNTIME_DOWNLOAD:
    "Amble could not download the watch voice runtime. Check this computer's internet connection and try again.",
  WATCH_LIVE_RUNTIME_CHECKSUM:
    "The downloaded watch voice runtime did not match its pinned checksum, so nothing was installed.",
  WATCH_LIVE_RUNTIME_PACKAGE:
    "The downloaded watch voice runtime is not a valid package, so nothing was installed.",
};

export class WatchLiveRuntimeError extends Error {
  constructor(readonly code: WatchLiveRuntimeFailure) {
    super(MESSAGES[code]);
    this.name = "WatchLiveRuntimeError";
  }
}

export interface WatchLiveRuntimeState {
  schemaVersion: 1;
  version: string;
  platform: string;
  sha256: string;
  installedAt: string;
  ownerOptIn: true;
}

export type WatchLiveRuntimeStatus =
  | { status: "absent" }
  | { status: "ready"; state: WatchLiveRuntimeState };

export function watchLiveRuntimeDir(modelsDir: string): string {
  return path.join(modelsDir, "voice", "watch-live-runtime");
}

/** `<os>-<arch>` as `process.platform` and `process.arch`, matching a release entry. */
export function watchLiveRuntimePlatform(): string {
  return `${process.platform}-${process.arch}`;
}

function statePath(modelsDir: string): string {
  return path.join(watchLiveRuntimeDir(modelsDir), "state.json");
}

function validRelease(release: WatchLiveRuntimeRelease): boolean {
  const asset = `amble-watch-live-runtime-${release.platform}-${release.version}.zip`;
  return (
    release.url.startsWith(RELEASE_BASE) &&
    release.url.endsWith(`/${asset}`) &&
    SHA256.test(release.sha256) &&
    Number.isSafeInteger(release.bytes) &&
    release.bytes > 0 &&
    release.bytes <= MAX_ARCHIVE_BYTES
  );
}

export function watchLiveRuntimeInstallable(
  platform: string,
  releases: Readonly<Record<string, WatchLiveRuntimeRelease>> = WATCH_LIVE_RUNTIME_RELEASES,
): boolean {
  const release = releases[platform];
  return release !== undefined && validRelease(release);
}

export async function watchLiveRuntimeStatus(modelsDir: string): Promise<WatchLiveRuntimeStatus> {
  try {
    const raw = await readFile(statePath(modelsDir), "utf8");
    const state = JSON.parse(raw) as WatchLiveRuntimeState;
    if (
      state.schemaVersion !== 1 ||
      state.ownerOptIn !== true ||
      typeof state.version !== "string" ||
      typeof state.platform !== "string" ||
      !SHA256.test(state.sha256)
    )
      return { status: "absent" };
    return { status: "ready", state };
  } catch {
    return { status: "absent" };
  }
}

export interface InstallWatchLiveRuntimeInput {
  /** The speech models directory; the runtime installs beside it. */
  modelsDir: string;
  /** An explicit Owner action. A default or inferred value is not consent. */
  ownerOptIn: boolean;
  platform: string;
  releases?: Readonly<Record<string, WatchLiveRuntimeRelease>>;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}

const inFlight = new Map<string, Promise<void>>();

export function installWatchLiveRuntime(input: InstallWatchLiveRuntimeInput): Promise<void> {
  if (input.ownerOptIn !== true)
    return Promise.reject(new WatchLiveRuntimeError("WATCH_LIVE_RUNTIME_OWNER_OPT_IN_REQUIRED"));
  const running = inFlight.get(input.modelsDir);
  if (running) return running;
  const started = runInstall(input).finally(() => inFlight.delete(input.modelsDir));
  inFlight.set(input.modelsDir, started);
  return started;
}

async function runInstall(input: InstallWatchLiveRuntimeInput): Promise<void> {
  const release = (input.releases ?? WATCH_LIVE_RUNTIME_RELEASES)[input.platform];
  if (!release || release.platform !== input.platform || !validRelease(release))
    throw new WatchLiveRuntimeError("WATCH_LIVE_RUNTIME_UNAVAILABLE");
  const signal = input.signal ?? new AbortController().signal;
  const parent = path.dirname(watchLiveRuntimeDir(input.modelsDir));
  const suffix = randomUUID().slice(0, 8);
  const archivePath = path.join(parent, ".downloads", `watch-live-runtime-${suffix}.zip`);
  const staging = path.join(parent, `.watch-live-runtime-install-${suffix}`);
  try {
    await downloadVerifiedToFile({
      url: release.url,
      sha256: release.sha256,
      expectedBytes: release.bytes,
      destination: archivePath,
      maxBytes: MAX_ARCHIVE_BYTES,
      signal,
      fetcher: input.fetcher,
    });
    await mkdir(parent, { recursive: true, mode: 0o700 });
    await extractVerifiedArchive({
      archivePath,
      destination: staging,
      format: "zip",
      // The package is zipped under one `amble-watch-live-runtime/` folder.
      stripComponents: 1,
      maxEntries: MAX_ENTRIES,
      maxExpandedBytes: MAX_EXPANDED_BYTES,
      signal,
    });
    const manifest = JSON.parse(await readFile(path.join(staging, "manifest.json"), "utf8")) as {
      schemaVersion?: number;
      name?: string;
      platform?: string;
    };
    if (
      manifest.schemaVersion !== 1 ||
      manifest.name !== "amble-watch-live-runtime" ||
      manifest.platform !== input.platform
    )
      throw new WatchLiveRuntimeError("WATCH_LIVE_RUNTIME_PACKAGE");
    const state: WatchLiveRuntimeState = {
      schemaVersion: 1,
      version: release.version,
      platform: release.platform,
      sha256: release.sha256,
      installedAt: new Date().toISOString(),
      ownerOptIn: true,
    };
    await writeFile(path.join(staging, "state.json"), `${JSON.stringify(state, null, 2)}\n`, {
      mode: 0o600,
    });
    const target = watchLiveRuntimeDir(input.modelsDir);
    await rm(target, { recursive: true, force: true });
    await rename(staging, target);
  } catch (error) {
    if (error instanceof WatchLiveRuntimeError) throw error;
    if (error instanceof ToolRuntimeError) throw translate(error);
    throw error;
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    await rm(archivePath, { force: true }).catch(() => undefined);
    await rmdir(path.dirname(archivePath)).catch(() => undefined);
  }
}

/** Deletes the optional runtime. Watch calls fall back to the unavailable reason. */
export async function removeWatchLiveRuntime(modelsDir: string): Promise<void> {
  await rm(watchLiveRuntimeDir(modelsDir), { recursive: true, force: true });
}

function translate(error: ToolRuntimeError): WatchLiveRuntimeError {
  switch (error.code) {
    case "TOOL_RUNTIME_INTEGRITY":
      return new WatchLiveRuntimeError("WATCH_LIVE_RUNTIME_CHECKSUM");
    case "TOOL_RUNTIME_DOWNLOAD":
      return new WatchLiveRuntimeError("WATCH_LIVE_RUNTIME_DOWNLOAD");
    default:
      return new WatchLiveRuntimeError("WATCH_LIVE_RUNTIME_PACKAGE");
  }
}
