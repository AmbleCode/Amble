import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, rmdir } from "node:fs/promises";
import path from "node:path";
import {
  currentPlatform,
  pronunciationAddonDir,
  verifyPronunciationAddonDir,
  type PronunciationAddonState,
} from "../../../server/speech/providers/local/kokoro/pronunciation-addon.js";
import {
  downloadVerifiedToFile,
  extractVerifiedArchive,
  ToolRuntimeError,
} from "../../agent-tools/tool-runtime/index.js";

// Installs the optional eSpeak NG pronunciation add-on (ADR-0177). The release is compiled into the
// host, never taken from a client, and an install only replaces the old one after the new files
// verify against their manifest.

// The add-on has its own repository, apart from Amble, because eSpeak NG is GPL-3.0-or-later (ADR-0177).
const RELEASE_BASE = "https://github.com/AmbleCode/amble-espeak-ng-addon/releases/download/";
const SHA256 = /^[a-f0-9]{64}$/u;
const MAX_ARCHIVE_BYTES = 80 * 1024 * 1024;
const MAX_ENTRIES = 2_000;
const MAX_EXPANDED_BYTES = 120 * 1024 * 1024;

export interface PronunciationAddonRelease {
  /** `<os>-<arch>`, as `process.platform` and `process.arch`. */
  platform: string;
  version: string;
  /** An asset of a release of the add-on repository, named `amble-espeak-ng-<platform>-<version>.zip`. */
  url: string;
  sha256: string;
  bytes: number;
}

/**
 * Published add-on packages, by platform. Empty until a package is built, reviewed (ADR-0177 release
 * gate) and published: with no entry, installing reports the add-on as unavailable.
 */
export const PRONUNCIATION_ADDON_RELEASES: Readonly<Record<string, PronunciationAddonRelease>> = {};

export type PronunciationAddonFailure =
  | "PRONUNCIATION_ADDON_UNAVAILABLE"
  | "PRONUNCIATION_ADDON_DOWNLOAD"
  | "PRONUNCIATION_ADDON_CHECKSUM"
  | "PRONUNCIATION_ADDON_PACKAGE";

const MESSAGES: Record<PronunciationAddonFailure, string> = {
  PRONUNCIATION_ADDON_UNAVAILABLE:
    "The pronunciation add-on is not available for this computer yet.",
  PRONUNCIATION_ADDON_DOWNLOAD:
    "Amble could not download the pronunciation add-on. Check this computer's internet connection and try again.",
  PRONUNCIATION_ADDON_CHECKSUM:
    "The downloaded pronunciation add-on did not match its checksum, so nothing was installed.",
  PRONUNCIATION_ADDON_PACKAGE:
    "The downloaded pronunciation add-on is not a valid package, so nothing was installed.",
};

export class PronunciationAddonError extends Error {
  constructor(readonly code: PronunciationAddonFailure) {
    super(MESSAGES[code]);
    this.name = "PronunciationAddonError";
  }
}

export interface InstallPronunciationAddonInput {
  /** The speech models directory; the add-on installs beside it. */
  modelsDir: string;
  platform?: string;
  releases?: Readonly<Record<string, PronunciationAddonRelease>>;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}

function validRelease(release: PronunciationAddonRelease): boolean {
  const asset = `amble-espeak-ng-${release.platform}-${release.version}.zip`;
  return (
    release.url.startsWith(RELEASE_BASE) &&
    release.url.endsWith(`/${asset}`) &&
    SHA256.test(release.sha256) &&
    Number.isSafeInteger(release.bytes) &&
    release.bytes > 0 &&
    release.bytes <= MAX_ARCHIVE_BYTES
  );
}

const inFlight = new Map<string, Promise<void>>();

/** What Settings can offer: an install is possible only when a release exists for this platform. */
export function pronunciationAddonInstallable(
  platform: string = currentPlatform(),
  releases: Readonly<Record<string, PronunciationAddonRelease>> = PRONUNCIATION_ADDON_RELEASES,
): boolean {
  const release = releases[platform];
  return release !== undefined && validRelease(release);
}

export function installPronunciationAddon(input: InstallPronunciationAddonInput): Promise<void> {
  const running = inFlight.get(input.modelsDir);
  if (running) return running;
  const started = runInstall(input).finally(() => inFlight.delete(input.modelsDir));
  inFlight.set(input.modelsDir, started);
  return started;
}

async function runInstall(input: InstallPronunciationAddonInput): Promise<void> {
  const platform = input.platform ?? currentPlatform();
  const release = (input.releases ?? PRONUNCIATION_ADDON_RELEASES)[platform];
  if (!release || release.platform !== platform || !validRelease(release))
    throw new PronunciationAddonError("PRONUNCIATION_ADDON_UNAVAILABLE");
  const signal = input.signal ?? new AbortController().signal;
  const parent = path.dirname(pronunciationAddonDir(input.modelsDir));
  const suffix = randomUUID().slice(0, 8);
  const archivePath = path.join(parent, ".downloads", `espeak-ng-${suffix}.zip`);
  const staging = path.join(parent, `.espeak-ng-install-${suffix}`);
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
      // The package is zipped under one `espeak-ng/` folder.
      stripComponents: 1,
      maxEntries: MAX_ENTRIES,
      maxExpandedBytes: MAX_EXPANDED_BYTES,
      signal,
    });
    const state = await verifyPronunciationAddonDir(staging, platform);
    if (state.status !== "ready") throw new PronunciationAddonError("PRONUNCIATION_ADDON_PACKAGE");
    const target = pronunciationAddonDir(input.modelsDir);
    await rm(target, { recursive: true, force: true });
    await rename(staging, target);
  } catch (error) {
    throw translate(error);
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    await rm(archivePath, { force: true }).catch(() => undefined);
    // Only an empty folder is removed; another download in progress keeps it.
    await rmdir(path.dirname(archivePath)).catch(() => undefined);
  }
}

/** Deletes the add-on. Voices that used it fall back to the English frontend. */
export async function removePronunciationAddon(modelsDir: string): Promise<void> {
  await rm(pronunciationAddonDir(modelsDir), { recursive: true, force: true });
}

function translate(error: unknown): unknown {
  if (error instanceof PronunciationAddonError) return error;
  if (!(error instanceof ToolRuntimeError)) return error;
  if (error.code === "TOOL_RUNTIME_INTEGRITY")
    return new PronunciationAddonError("PRONUNCIATION_ADDON_CHECKSUM");
  if (error.code === "TOOL_RUNTIME_ARCHIVE")
    return new PronunciationAddonError("PRONUNCIATION_ADDON_PACKAGE");
  if (error.code === "TOOL_RUNTIME_CANCELLED") return error;
  return new PronunciationAddonError("PRONUNCIATION_ADDON_DOWNLOAD");
}

export type { PronunciationAddonState };
