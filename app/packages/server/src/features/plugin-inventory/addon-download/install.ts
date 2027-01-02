import { resolveHomeFolder } from "../../../server/home-folder.js";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { gt, valid } from "semver";
import { releaseInstallVersion } from "../../../server/plugins/builtin/addons.js";
import {
  downloadVerifiedToFile,
  extractVerifiedArchive,
  ToolRuntimeError,
} from "../../agent-tools/tool-runtime/index.js";
import {
  downloadInstallFiles,
  readDeclaredInstallFiles,
  selectInstallFiles,
  type InstallFile,
} from "./install-files.js";

const RELEASE_BASE = "https://github.com/AmbleCode/amble-plugins/releases/download/";
// Amble's own plugins release from their own repository. A request may name one of these
// repositories; the id-to-repository pairing is fixed here, never inferred from the URL or a
// registry's free text.
const ADDON_REPOSITORIES: Readonly<Record<string, string>> = {
  "amble-design": "https://github.com/AmbleCode/amble-design",
  "video-editor": "https://github.com/AmbleCode/amble-video-editor",
  "amble-teams": "https://github.com/AmbleCode/amble-teams",
  "terminal-appearance": "https://github.com/AmbleCode/amble-terminal-appearance",
  "github-panel": "https://github.com/AmbleCode/amble-github-panel",
  "vscodium-ide": "https://github.com/AmbleCode/amble-vscodium-ide",
  "amble-notebooks": "https://github.com/AmbleCode/amble-notebooks",
  "craft-anything": "https://github.com/AmbleCode/amble-craft-anything",
  "amble-organization": "https://github.com/AmbleCode/amble-organization",
  "research-marimo": "https://github.com/AmbleCode/amble-research-marimo",
  "amble-containers": "https://github.com/AmbleCode/amble-containers",
  "amble-canvas": "https://github.com/AmbleCode/amble-openpencil",
};
const RELEASE_TAG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;
const PLUGIN_ID = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,40})?$/u;
const SHA256 = /^[a-f0-9]{64}$/u;
const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
// The Video editor carries its models so that nothing is fetched from a third party when it runs.
const LARGER_ARCHIVES: Readonly<Record<string, number>> = { "video-editor": 150 * 1024 * 1024 };
const MAX_CHECKSUM_BYTES = 256 * 1024;
const MAX_ENTRIES = 4_000;
const MAX_EXPANDED_BYTES = 200 * 1024 * 1024;

export interface AddonDownloadRequest {
  id: string;
  version: string;
  url: string;
  checksumsUrl: string;
  sha256: string;
  /** The reviewed add-on repository when the archive releases from there rather than amble-plugins. */
  repository?: string;
}

/** The part of the plugin service this feature needs. Installing a directory also enables it. */
export interface AddonPluginPort {
  inspectDirectory(directory: string): Promise<{ id: string }>;
  installDirectory(input: { path: string }): Promise<PluginListItem>;
  /**
   * Where an installed plugin's files are, and the version of the copy that ships with the app
   * when it is that bundled add-on; absent on runtimes that cannot update add-ons.
   */
  addonSource?(id: string): Promise<{ path: string; bundledVersion?: string } | null>;
  /** Point an installed plugin at a newer copy of itself, keeping its state. */
  replaceAddonDirectory?(input: { id: string; path: string }): Promise<PluginListItem>;
}

export interface InstallAddonInput {
  request: AddonDownloadRequest;
  plugins: AddonPluginPort;
  /** The host's private home; add-ons are extracted under `<home>/addons`. */
  home: string;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  /** The computer install files are chosen for; this one unless a test says otherwise. */
  target?: { platform: string; arch: string };
}

export type AddonDownloadFailure =
  | "ADDON_DOWNLOAD_REQUEST"
  | "ADDON_DOWNLOAD_UNAVAILABLE"
  | "ADDON_DOWNLOAD_CHECKSUM"
  | "ADDON_DOWNLOAD_PACKAGE"
  | "ADDON_DOWNLOAD_CURRENT"
  | "ADDON_DOWNLOAD_OTHER_SOURCE";

const MESSAGES: Record<AddonDownloadFailure, string> = {
  ADDON_DOWNLOAD_REQUEST: "That add-on download is not an official Amble release.",
  ADDON_DOWNLOAD_UNAVAILABLE:
    "Amble could not download the add-on. Check this computer's internet connection and try again.",
  ADDON_DOWNLOAD_CHECKSUM:
    "The downloaded add-on did not match its published checksum, so nothing was installed.",
  ADDON_DOWNLOAD_PACKAGE: "The downloaded add-on is not a valid Amble add-on package.",
  ADDON_DOWNLOAD_CURRENT:
    "This computer already has this add-on at this version or a newer one, so nothing changed.",
  ADDON_DOWNLOAD_OTHER_SOURCE:
    "This computer has this plugin from another source. Remove it in Settings > Plugins before installing the official release.",
};

export class AddonDownloadError extends Error {
  constructor(readonly code: AddonDownloadFailure) {
    super(MESSAGES[code]);
    this.name = "AddonDownloadError";
  }
}

/** Accept only the exact official asset names for this add-on; the host does not trust the client. */
export function validateAddonRequest(request: AddonDownloadRequest): void {
  const archive = `${request.id}-${request.version}.zip`;
  if (
    !PLUGIN_ID.test(request.id) ||
    !VERSION.test(request.version) ||
    !SHA256.test(request.sha256) ||
    !request.url.endsWith(`/${archive}`)
  )
    throw new AddonDownloadError("ADDON_DOWNLOAD_REQUEST");
  if (request.repository !== undefined) {
    const repository = ADDON_REPOSITORIES[request.id];
    const base = repository ? `${repository}/releases/download/` : "";
    const tag = `v${request.version}`;
    if (
      !base ||
      request.repository !== repository ||
      request.url !== `${base}${tag}/${archive}` ||
      request.checksumsUrl !== `${base}${tag}/SHA256SUMS-${request.id}.txt`
    )
      throw new AddonDownloadError("ADDON_DOWNLOAD_REQUEST");
    return;
  }
  if (!request.url.startsWith(RELEASE_BASE)) throw new AddonDownloadError("ADDON_DOWNLOAD_REQUEST");
  const tag = request.url.slice(RELEASE_BASE.length, -(archive.length + 1));
  const official = [`SHA256SUMS-extensions.txt`, `SHA256SUMS-${request.id}.txt`].map(
    (name) => `${RELEASE_BASE}${tag}/${name}`,
  );
  if (!RELEASE_TAG.test(tag) || !official.includes(request.checksumsUrl))
    throw new AddonDownloadError("ADDON_DOWNLOAD_REQUEST");
}

/** The published SHA-256 for exactly one archive name, or undefined if absent or ambiguous. */
export function publishedChecksum(text: string, archive: string): string | undefined {
  const matches = text
    .split(/\r?\n/u)
    .map((line) => /^([a-fA-F0-9]{64}) [ *](.+?)\s*$/u.exec(line))
    .filter((match): match is RegExpExecArray => match !== null && match[2] === archive);
  return matches.length === 1 ? matches[0][1].toLowerCase() : undefined;
}

async function readChecksums(url: string, signal: AbortSignal, fetcher: typeof fetch) {
  try {
    const response = await fetcher(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
      redirect: "follow",
      credentials: "omit",
      headers: { "Accept-Encoding": "identity" },
    });
    const declared = Number(response.headers.get("content-length") ?? 0);
    if (!response.ok || !response.url.startsWith("https://") || declared > MAX_CHECKSUM_BYTES) {
      await response.body?.cancel();
      throw new AddonDownloadError("ADDON_DOWNLOAD_UNAVAILABLE");
    }
    const text = await response.text();
    if (text.length > MAX_CHECKSUM_BYTES)
      throw new AddonDownloadError("ADDON_DOWNLOAD_UNAVAILABLE");
    return text;
  } catch (error) {
    if (error instanceof AddonDownloadError) throw error;
    throw new AddonDownloadError("ADDON_DOWNLOAD_UNAVAILABLE");
  }
}

/** The version of this add-on's earlier release install; see `releaseInstallVersion`. */
export function previousReleaseVersion(
  sourcePath: string,
  home: string,
  id: string,
): string | null {
  return releaseInstallVersion(sourcePath, home, id);
}

/**
 * Nothing to replace for a new add-on. An installed one is replaced only when it is this
 * installer's own release install, or the copy that ships with the app, and the request is
 * strictly newer than it; any other plugin with the same ID is left alone. `removable` is true
 * only for the installer's own folder: a bundled copy is never deleted.
 */
async function previousInstall(
  input: InstallAddonInput,
): Promise<{ path: string; removable: boolean } | null> {
  const existing = (await input.plugins.addonSource?.(input.request.id)) ?? null;
  if (!existing) return null;
  if (!input.plugins.replaceAddonDirectory) throw new AddonDownloadError("ADDON_DOWNLOAD_CURRENT");
  const released = releaseInstallVersion(existing.path, input.home, input.request.id);
  const installed = released ?? existing.bundledVersion ?? null;
  if (!installed || !valid(installed)) throw new AddonDownloadError("ADDON_DOWNLOAD_OTHER_SOURCE");
  if (!valid(input.request.version) || !gt(input.request.version, installed))
    throw new AddonDownloadError("ADDON_DOWNLOAD_CURRENT");
  return { path: existing.path, removable: released !== null };
}

/** A package that states its own version must state the one that was requested. */
async function assertPackageVersion(directory: string, version: string): Promise<void> {
  let text: string;
  try {
    text = await readFile(path.join(directory, "package.json"), "utf8");
  } catch {
    return;
  }
  let declared: unknown;
  try {
    declared = (JSON.parse(text) as { version?: unknown }).version;
  } catch {
    throw new AddonDownloadError("ADDON_DOWNLOAD_PACKAGE");
  }
  if (declared !== undefined && declared !== version)
    throw new AddonDownloadError("ADDON_DOWNLOAD_PACKAGE");
}

async function requiredInstallFiles(
  input: InstallAddonInput,
  directory: string,
): Promise<InstallFile[]> {
  const declared = await readDeclaredInstallFiles(directory).catch(() => {
    throw new AddonDownloadError("ADDON_DOWNLOAD_PACKAGE");
  });
  const files = selectInstallFiles(
    declared,
    ADDON_REPOSITORIES[input.request.id],
    input.target ?? { platform: process.platform, arch: process.arch },
  );
  if (!files) throw new AddonDownloadError("ADDON_DOWNLOAD_PACKAGE");
  return files;
}

// A double click or a second client must not extract and install the same add-on twice.
const inFlight = new Map<string, Promise<PluginListItem>>();

/**
 * Download one official add-on ZIP, verify it against the release's checksum file, extract it into
 * permanent storage, then install and enable it through the ordinary directory install. Nothing is
 * installed unless every check passes; an extracted folder is removed when installation fails.
 */
export function installAddonDownload(input: InstallAddonInput): Promise<PluginListItem> {
  validateAddonRequest(input.request);
  const running = inFlight.get(input.request.id);
  if (running) return running;
  const started = runInstall(input).finally(() => inFlight.delete(input.request.id));
  inFlight.set(input.request.id, started);
  return started;
}

async function runInstall(input: InstallAddonInput): Promise<PluginListItem> {
  const { request, plugins } = input;
  const previous = await previousInstall(input);
  const signal = input.signal ?? new AbortController().signal;
  const archive = `${request.id}-${request.version}.zip`;
  const checksums = await readChecksums(request.checksumsUrl, signal, input.fetcher ?? fetch);
  if (publishedChecksum(checksums, archive) !== request.sha256)
    throw new AddonDownloadError("ADDON_DOWNLOAD_CHECKSUM");

  const suffix = randomUUID().slice(0, 8);
  const root = resolveHomeFolder(input.home, "addons");
  const archivePath = path.join(
    root,
    ".downloads",
    `${request.id}-${request.version}-${suffix}.zip`,
  );
  const directory = path.join(root, `${request.id}-${request.version}-${suffix}`);
  let extracted = false;
  try {
    await downloadVerifiedToFile({
      url: request.url,
      sha256: request.sha256,
      destination: archivePath,
      maxBytes: LARGER_ARCHIVES[request.id] ?? MAX_ARCHIVE_BYTES,
      signal,
      fetcher: input.fetcher,
    });
    await mkdir(root, { recursive: true, mode: 0o700 });
    await extractVerifiedArchive({
      archivePath,
      destination: directory,
      format: "zip",
      // Each package is zipped under one `<id>/` folder.
      stripComponents: 1,
      maxEntries: MAX_ENTRIES,
      maxExpandedBytes: MAX_EXPANDED_BYTES,
      signal,
    });
    extracted = true;
    const manifest = await plugins.inspectDirectory(directory).catch(() => {
      throw new AddonDownloadError("ADDON_DOWNLOAD_PACKAGE");
    });
    if (manifest.id !== request.id) throw new AddonDownloadError("ADDON_DOWNLOAD_PACKAGE");
    await assertPackageVersion(directory, request.version);
    // Everything the plugin needs arrives with it, so nothing is fetched on first use.
    await downloadInstallFiles({
      files: await requiredInstallFiles(input, directory),
      directory,
      signal,
      fetcher: input.fetcher,
    });
    if (!previous || !plugins.replaceAddonDirectory)
      return await plugins.installDirectory({ path: directory });
    const updated = await plugins.replaceAddonDirectory({ id: request.id, path: directory });
    // The earlier release folder is no longer used; failing to delete it leaves only a stale
    // folder. A bundled copy stays: the app owns it, and it is used again once it is newer.
    if (previous.removable)
      await rm(path.resolve(previous.path), { recursive: true, force: true }).catch(
        () => undefined,
      );
    return updated;
  } catch (error) {
    if (extracted) await rm(directory, { recursive: true, force: true }).catch(() => undefined);
    throw translate(error);
  } finally {
    await rm(archivePath, { force: true }).catch(() => undefined);
  }
}

function translate(error: unknown): unknown {
  if (!(error instanceof ToolRuntimeError)) return error;
  if (error.code === "TOOL_RUNTIME_INTEGRITY")
    return new AddonDownloadError("ADDON_DOWNLOAD_CHECKSUM");
  if (error.code === "TOOL_RUNTIME_ARCHIVE")
    return new AddonDownloadError("ADDON_DOWNLOAD_PACKAGE");
  if (error.code === "TOOL_RUNTIME_CANCELLED") return error;
  return new AddonDownloadError("ADDON_DOWNLOAD_UNAVAILABLE");
}
