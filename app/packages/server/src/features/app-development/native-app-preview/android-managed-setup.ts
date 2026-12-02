import path from "node:path";
import {
  chmod,
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { constants } from "node:fs";
import { randomUUID } from "node:crypto";
import { inflateRaw } from "node:zlib";
import { promisify } from "node:util";
import { setImmediate as yieldToEvents } from "node:timers/promises";
import { androidCommandLineToolsManifest } from "./android-tool-manifests.js";
import {
  ANDROID_REVIEWED_SDK_PINS,
  createAndroidSdkPackageManager,
  type AndroidSdkPackageStatus,
} from "./android-sdk-packages.js";
import {
  ANDROID_REVIEWED_JDK_PINS,
  createAndroidJdkManager,
  type AndroidJdkStatus,
} from "./android-jdk.js";
import {
  installManagedTool,
  ManagedToolError,
  type ManagedToolHost,
  type ManagedToolLicenseAcceptance,
  type ManagedToolManifest,
  type ManagedToolOperations,
} from "./managed-tools.js";

export type AndroidManagedSetupErrorCode =
  | "ANDROID_SETUP_UNAVAILABLE"
  | "ANDROID_SETUP_LICENSE_REQUIRED"
  | "ANDROID_SETUP_PATH_DENIED"
  | "ANDROID_SETUP_CANCELLED";

export class AndroidManagedSetupError extends Error {
  constructor(readonly code: AndroidManagedSetupErrorCode) {
    super(code);
    this.name = "AndroidManagedSetupError";
  }
}

export interface AndroidManagedSetupAcceptanceStore {
  read(): Promise<ManagedToolLicenseAcceptance | undefined>;
  write(value: ManagedToolLicenseAcceptance): Promise<void>;
}

export interface AndroidManagedSetupFilesystem {
  realpath(path: string): Promise<string | null>;
  readFile(path: string, maxBytes: number): Promise<string>;
  exists(path: string): Promise<boolean>;
}

export interface AndroidManagedSetupOptions {
  managedRoot: string;
  installationRoot: string;
  host: ManagedToolHost;
  acceptance: AndroidManagedSetupAcceptanceStore;
  filesystem: AndroidManagedSetupFilesystem;
  operations: ManagedToolOperations;
}

export interface AndroidManagedSetupStatus {
  manifest: AndroidCommandLineToolsManifest;
  acceptance: ManagedToolLicenseAcceptance | undefined;
  status: "available" | "installed" | "license-required" | "unsupported";
}

export interface AndroidManagedSetup {
  inspect(): Promise<AndroidManagedSetupStatus>;
  inspectSdkPackages?(): Promise<readonly AndroidSdkPackageStatus[]>;
  installSdkPackage?(
    id: string,
    acceptance: ManagedToolLicenseAcceptance,
    signal: AbortSignal,
    onProgress?: (bytes: number, total: number) => void,
  ): Promise<void>;
  inspectJdk?(): Promise<AndroidJdkStatus>;
  installJdk?(
    acceptance: ManagedToolLicenseAcceptance,
    signal: AbortSignal,
    onProgress?: (bytes: number, total: number) => void,
  ): Promise<string>;
  managedJavaHome?(): Promise<string | undefined>;
  recordAcceptance(value: ManagedToolLicenseAcceptance): Promise<void>;
  install(signal: AbortSignal): Promise<void>;
  installationRoot(): string;
  managedSdkRoot?(): Promise<string | undefined>;
}

type AndroidCommandLineToolsManifest = ManagedToolManifest;

const contained = (root: string, candidate: string): boolean => {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};

function setupError(error: unknown): AndroidManagedSetupError {
  if (error instanceof AndroidManagedSetupError) return error;
  if (error instanceof ManagedToolError) {
    if (
      error.code === "MANAGED_TOOL_LICENSE_REQUIRED" ||
      error.code === "MANAGED_TOOL_LICENSE_STALE"
    )
      return new AndroidManagedSetupError("ANDROID_SETUP_LICENSE_REQUIRED");
    if (error.code === "MANAGED_TOOL_CANCELLED")
      return new AndroidManagedSetupError("ANDROID_SETUP_CANCELLED");
  }
  return new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
}

async function installedRelease(
  options: AndroidManagedSetupOptions,
  root: string,
  installationRoot: string,
  snapshot: ManagedToolManifest,
  current: ManagedToolLicenseAcceptance | undefined,
): Promise<boolean> {
  if (!current?.accepted) return false;
  let installed: string | null = null;
  let marker: Partial<ManagedToolManifest> | undefined;
  try {
    installed = await options.filesystem.realpath(installationRoot);
    marker = JSON.parse(
      await options.filesystem.readFile(
        path.join(installationRoot, ".amble-managed.json"),
        16 * 1024,
      ),
    ) as Partial<ManagedToolManifest>;
  } catch {
    return false;
  }
  if (
    !installed ||
    !contained(root, installed) ||
    marker.id !== snapshot.id ||
    marker.version !== snapshot.version ||
    marker.sha256 !== snapshot.sha256 ||
    marker.licenseTextDigest !== snapshot.licenseTextDigest
  )
    return false;
  const suffix = options.host.platform === "win32" ? ".bat" : "";
  const required = await Promise.all([
    options.filesystem.exists(path.join(installationRoot, `bin/sdkmanager${suffix}`)),
    options.filesystem.exists(path.join(installationRoot, `bin/avdmanager${suffix}`)),
    options.filesystem.exists(path.join(installationRoot, "lib/sdkmanager-classpath.jar")),
    options.filesystem.exists(path.join(installationRoot, "source.properties")),
  ]);
  return required.every(Boolean);
}

export function createAndroidManagedSetup(
  options: AndroidManagedSetupOptions,
): AndroidManagedSetup {
  const root = path.resolve(options.managedRoot);
  const installationRoot = path.resolve(options.installationRoot);
  if (
    !path.isAbsolute(options.managedRoot) ||
    !path.isAbsolute(options.installationRoot) ||
    options.managedRoot.includes("\0") ||
    !contained(root, installationRoot)
  )
    throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
  const manifest = androidCommandLineToolsManifest(options.host);
  if (!manifest) throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
  const snapshot = Object.freeze({
    ...manifest,
    supportedHosts: Object.freeze(
      manifest.supportedHosts.map((host) => Object.freeze({ ...host })),
    ),
  });
  const readAcceptance = async (): Promise<ManagedToolLicenseAcceptance | undefined> => {
    const value = await options.acceptance.read();
    return value ? Object.freeze({ ...value }) : undefined;
  };
  const verifyRoot = async (candidate: string): Promise<void> => {
    const managed = await options.filesystem.realpath(root);
    const actual = await options.filesystem.realpath(candidate);
    if (!managed || !actual || !contained(managed, actual))
      throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
  };
  return {
    async inspect() {
      const acceptance = await readAcceptance();
      const current =
        acceptance?.artifactId === snapshot.id &&
        acceptance.version === snapshot.version &&
        acceptance.sourceUrl === snapshot.sourceUrl &&
        acceptance.sha256 === snapshot.sha256 &&
        acceptance.licenseTextDigest === snapshot.licenseTextDigest
          ? acceptance
          : undefined;
      const ready = await installedRelease(options, root, installationRoot, snapshot, current);
      let status: AndroidManagedSetupStatus["status"] = "license-required";
      if (current?.accepted) status = "available";
      if (ready) status = "installed";
      return {
        manifest: snapshot,
        acceptance: current,
        status,
      };
    },
    async recordAcceptance(value) {
      if (
        typeof value.accepted !== "boolean" ||
        value.artifactId !== snapshot.id ||
        value.version !== snapshot.version ||
        value.sourceUrl !== snapshot.sourceUrl ||
        value.sha256 !== snapshot.sha256 ||
        value.licenseTextDigest !== snapshot.licenseTextDigest
      )
        throw new AndroidManagedSetupError("ANDROID_SETUP_LICENSE_REQUIRED");
      await options.acceptance.write(Object.freeze({ ...value }));
    },
    async install(signal) {
      try {
        const acceptance = await readAcceptance();
        if (!acceptance?.accepted)
          throw new AndroidManagedSetupError("ANDROID_SETUP_LICENSE_REQUIRED");
        await verifyRoot(root);
        const operations: ManagedToolOperations = {
          ...options.operations,
          host: options.host,
          install: async (staged, selected, installSignal) => {
            await verifyRoot(staged);
            await options.operations.install(staged, selected, installSignal);
          },
        };
        await installManagedTool(snapshot, acceptance, operations, signal);
      } catch (error) {
        throw setupError(error);
      }
    },
    installationRoot: () => installationRoot,
  };
}

const systemInstallLocks = new Set<string>();
const MAX_CONSENT_BYTES = 16 * 1024;
const MAX_EXTRACTED_ENTRIES = 4096;
const MAX_EXTRACTED_BYTES = 512 * 1024 * 1024;

export async function validateAndroidManagedExtraction(root: string): Promise<readonly string[]> {
  const result: string[] = [];
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (result.length >= MAX_EXTRACTED_ENTRIES)
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      const candidate = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
      result.push(candidate);
      if (entry.isDirectory()) await visit(candidate);
    }
  };
  await visit(root);
  return result;
}

interface ZipEntry {
  name: string;
  compressed: number;
  expanded: number;
  method: number;
  offset: number;
  crc: number;
  flags: number;
  directory: boolean;
}
const inflateRawAsync = promisify(inflateRaw);
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value >>> 0;
});
async function crc32(buffer: Uint8Array, signal: AbortSignal): Promise<number> {
  let crc = 0xffffffff;
  for (let offset = 0; offset < buffer.length; offset += 65536) {
    if (signal.aborted) throw new AndroidManagedSetupError("ANDROID_SETUP_CANCELLED");
    const end = Math.min(buffer.length, offset + 65536);
    for (let index = offset; index < end; index++)
      crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[index]!) & 255]!;
    await yieldToEvents();
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function safeZipName(value: string): boolean {
  const relative = value.endsWith("/") ? value.slice(0, -1) : value;
  const unsafeCharacter = (part: string): boolean => {
    for (const character of part) {
      const code = character.charCodeAt(0);
      if (code < 0x20 || '<>:"|?*'.includes(character)) return true;
    }
    return false;
  };
  return (
    relative.length > 0 &&
    relative.length <= 1024 &&
    !relative.includes("\\") &&
    !path.isAbsolute(relative) &&
    !relative
      .split("/")
      .some(
        (part) =>
          part === "." ||
          part === ".." ||
          part === "" ||
          unsafeCharacter(part) ||
          /[. ]$/u.test(part) ||
          /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(part),
      )
  );
}

async function readOwnedText(root: string, candidate: string, maxBytes: number): Promise<string> {
  const canonical = await realpath(candidate);
  if (!contained(root, canonical) || path.resolve(canonical) !== path.resolve(candidate))
    throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
  const handle = await open(candidate, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > maxBytes)
      throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
    const buffer = Buffer.alloc(maxBytes + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const result = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!result.bytesRead) break;
      offset += result.bytesRead;
    }
    if (offset > maxBytes) throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
    return buffer.subarray(0, offset).toString("utf8");
  } finally {
    await handle.close();
  }
}
async function readAt(
  handle: Awaited<ReturnType<typeof open>>,
  offset: number,
  length: number,
): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  // One read may return fewer bytes than asked for before the end of the file. Keep filling
  // until the buffer is complete; only a true end of file means the archive is truncated.
  let filled = 0;
  while (filled < length) {
    const result = await handle.read(buffer, filled, length - filled, offset + filled);
    if (!result.bytesRead) throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
    filled += result.bytesRead;
  }
  return buffer;
}
async function readZipEntries(
  archive: string,
): Promise<{ handle: Awaited<ReturnType<typeof open>>; entries: ZipEntry[] }> {
  const handle = await open(archive, "r");
  try {
    const size = (await handle.stat()).size;
    if (size > 512 * 1024 * 1024) throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
    const tailLength = Math.min(size, 65_557);
    const tail = await readAt(handle, size - tailLength, tailLength);
    let eocd = -1;
    for (let index = tail.length - 22; index >= 0; index -= 1)
      if (tail.readUInt32LE(index) === 0x06054b50) {
        eocd = index;
        break;
      }
    if (eocd < 0) throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
    const count = tail.readUInt16LE(eocd + 10);
    const centralSize = tail.readUInt32LE(eocd + 12);
    const centralOffset = tail.readUInt32LE(eocd + 16);
    if (
      count > MAX_EXTRACTED_ENTRIES ||
      centralSize > 16 * 1024 * 1024 ||
      centralOffset + centralSize > size
    )
      throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
    const central = await readAt(handle, centralOffset, centralSize);
    const entries: ZipEntry[] = [];
    const names = new Set<string>();
    let cursor = 0;
    let expandedTotal = 0;
    while (entries.length < count) {
      const parsed = parseZipEntry(central, cursor, size, names);
      expandedTotal += parsed.entry.expanded;
      if (expandedTotal > MAX_EXTRACTED_BYTES)
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      names.add(parsed.entry.name);
      entries.push(parsed.entry);
      cursor = parsed.next;
    }
    return { handle, entries };
  } catch (error) {
    await handle.close();
    throw error;
  }
}

function parseZipEntry(
  central: Buffer,
  cursor: number,
  archiveSize: number,
  names: ReadonlySet<string>,
): { entry: ZipEntry; next: number } {
  if (cursor + 46 > central.length || central.readUInt32LE(cursor) !== 0x02014b50)
    throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
  const flags = central.readUInt16LE(cursor + 8);
  const method = central.readUInt16LE(cursor + 10);
  const madeBy = central.readUInt16LE(cursor + 4);
  const externalAttributes = central.readUInt32LE(cursor + 38);
  const compressed = central.readUInt32LE(cursor + 20);
  const expanded = central.readUInt32LE(cursor + 24);
  const crc = central.readUInt32LE(cursor + 16);
  const nameLength = central.readUInt16LE(cursor + 28);
  const extraLength = central.readUInt16LE(cursor + 30);
  const commentLength = central.readUInt16LE(cursor + 32);
  const offset = central.readUInt32LE(cursor + 42);
  const name = central.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
  if (compressed > 128 * 1024 * 1024 || expanded > 128 * 1024 * 1024)
    throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
  if (
    !safeZipName(name) ||
    names.has(name) ||
    (flags & 0x1) !== 0 ||
    ![0, 8].includes(method) ||
    (madeBy >>> 8 === 3 && ((externalAttributes >>> 16) & 0xf000) === 0xa000)
  )
    throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
  if (
    offset + 30 + nameLength > archiveSize ||
    offset + 30 + nameLength + extraLength + compressed > archiveSize
  )
    throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
  return {
    entry: {
      name,
      compressed,
      expanded,
      method,
      offset,
      crc,
      flags,
      directory: name.endsWith("/"),
    },
    next: cursor + 46 + nameLength + extraLength + commentLength,
  };
}

export async function validateAndroidManagedArchive(archive: string): Promise<readonly string[]> {
  const { handle, entries } = await readZipEntries(archive);
  await handle.close();
  return entries.map((entry) => entry.name);
}

async function ensureArchiveDirectory(root: string, directory: string): Promise<void> {
  if (!contained(root, directory)) throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
  let current = root;
  for (const segment of path.relative(root, directory).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    let metadata = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return undefined;
    });
    if (!metadata) {
      await mkdir(current, { mode: 0o700 });
      metadata = await lstat(current);
    }
    if (
      !metadata.isDirectory() ||
      metadata.isSymbolicLink() ||
      path.resolve(await realpath(current)) !== current
    )
      throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
  }
}

export async function extractAndroidManagedArchive(
  archive: string,
  destination: string,
  signal: AbortSignal,
): Promise<void> {
  const { handle, entries } = await readZipEntries(archive);
  try {
    const root = await realpath(destination);
    if (path.resolve(root) !== path.resolve(destination))
      throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
    for (const entry of entries) {
      if (signal.aborted) throw new AndroidManagedSetupError("ANDROID_SETUP_CANCELLED");
      const target = path.resolve(destination, ...entry.name.split("/"));
      if (!root || !contained(root, target))
        throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
      if (entry.directory) {
        await ensureArchiveDirectory(root, target);
        continue;
      }
      await ensureArchiveDirectory(root, path.dirname(target));
      const header = await readAt(handle, entry.offset, 30);
      if (
        header.readUInt32LE(0) !== 0x04034b50 ||
        header.readUInt16LE(8) !== entry.method ||
        header.readUInt16LE(6) !== entry.flags
      )
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      const nameLength = header.readUInt16LE(26);
      const extraLength = header.readUInt16LE(28);
      const localName = (await readAt(handle, entry.offset + 30, nameLength)).toString("utf8");
      if (localName !== entry.name) throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      const compressed = await readAt(
        handle,
        entry.offset + 30 + nameLength + extraLength,
        entry.compressed,
      );
      const output =
        entry.method === 0
          ? compressed
          : await inflateRawAsync(compressed, { maxOutputLength: Math.max(1, entry.expanded) });
      if (output.byteLength !== entry.expanded)
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      if ((await crc32(output, signal)) !== entry.crc)
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      if (signal.aborted) throw new AndroidManagedSetupError("ANDROID_SETUP_CANCELLED");
      await writeFile(target, output, { flag: "wx" });
      if (/^(?:cmdline-tools\/)?bin\/(?:sdkmanager|avdmanager)(?:\.bat)?$/u.test(entry.name))
        await chmod(target, 0o755);
    }
  } finally {
    await handle.close();
  }
}

export function createSystemAndroidManagedSetup(options: {
  managedRoot: string;
  host: ManagedToolHost;
  fetch?: typeof globalThis.fetch;
}): AndroidManagedSetup {
  const root = path.resolve(options.managedRoot);
  const manifest = androidCommandLineToolsManifest(options.host);
  if (!manifest) throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
  const installationRoot = path.join(root, "cmdline-tools", manifest.version);
  const sdkPackages = createAndroidSdkPackageManager({
    sdkRoot: path.join(root, "sdk"),
    artifactRoot: path.join(root, "sdk-artifacts"),
    host: options.host,
    pins: ANDROID_REVIEWED_SDK_PINS,
  });
  const jdk = createAndroidJdkManager({
    artifactRoot: path.join(root, "jdk-artifacts"),
    host: options.host,
    pin: ANDROID_REVIEWED_JDK_PINS.find(
      (pin) =>
        pin.host.platform === options.host.platform &&
        pin.host.architecture === options.host.architecture,
    ),
  });
  const consentPath = path.join(root, "consent", `${manifest.id}.json`);
  const assertOwnedRoot = async (): Promise<void> => {
    await mkdir(root, { recursive: true });
    const canonical = await realpath(root).catch(() => null);
    if (!canonical || path.resolve(canonical) !== root)
      throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
  };
  const assertOwnedDirectory = async (directory: string): Promise<void> => {
    await assertOwnedRoot();
    await ensureArchiveDirectory(root, directory);
    const canonical = await realpath(directory).catch(() => null);
    if (!canonical || path.resolve(canonical) !== path.resolve(directory))
      throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
  };
  const acceptance: AndroidManagedSetupAcceptanceStore = {
    async read() {
      let text: string;
      try {
        await assertOwnedRoot();
        await assertOwnedDirectory(path.dirname(consentPath));
        text = await readOwnedText(root, consentPath, MAX_CONSENT_BYTES);
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return undefined;
        if (error instanceof AndroidManagedSetupError) throw error;
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      }
      try {
        return JSON.parse(text) as ManagedToolLicenseAcceptance;
      } catch {
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      }
    },
    async write(value) {
      await assertOwnedRoot();
      await assertOwnedDirectory(path.dirname(consentPath));
      const text = JSON.stringify(value);
      if (Buffer.byteLength(text, "utf8") > MAX_CONSENT_BYTES)
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      const temporary = `${consentPath}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, text, { encoding: "utf8", flag: "wx" });
        await rename(temporary, consentPath);
      } finally {
        await rm(temporary, { force: true });
      }
    },
  };
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const operations: ManagedToolOperations = {
    host: options.host,
    async download(url, signal) {
      const response = await fetchImpl(url, { redirect: "manual", signal });
      const reader = response.body?.getReader();
      if (!reader) throw new Error();
      return {
        status: response.status,
        finalUrl: response.url || url,
        body: {
          async *[Symbol.asyncIterator]() {
            while (true) {
              const item = await reader.read();
              if (item.done) return;
              yield item.value;
            }
          },
        },
        close: async () => {
          await reader.cancel();
        },
      };
    },
    async createTempFile(signal) {
      if (signal.aborted) throw new AndroidManagedSetupError("ANDROID_SETUP_CANCELLED");
      await assertOwnedRoot();
      const staging = path.join(root, ".staging");
      await assertOwnedDirectory(staging);
      const archive = path.join(staging, `${manifest.version}-${randomUUID()}.zip`);
      const handle = await open(archive, "wx", 0o600);
      let closed = false;
      const close = async () => {
        if (!closed) {
          await handle.close();
          closed = true;
        }
      };
      return {
        write: async (chunk, writeSignal) => {
          if (writeSignal.aborted) throw new AndroidManagedSetupError("ANDROID_SETUP_CANCELLED");
          await handle.writeFile(chunk);
        },
        commit: async (commitSignal) => {
          if (commitSignal.aborted) throw new AndroidManagedSetupError("ANDROID_SETUP_CANCELLED");
          await close();
          return archive;
        },
        discard: async () => {
          await close();
          await rm(archive, { force: true });
        },
      };
    },
    async install(archive, _selected, signal) {
      const extractRoot = path.join(root, ".staging", `extract-${randomUUID()}`);
      await assertOwnedDirectory(extractRoot);
      try {
        const canonicalExtract = await realpath(extractRoot);
        if (path.resolve(canonicalExtract) !== path.resolve(extractRoot))
          throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
        await extractAndroidManagedArchive(archive, extractRoot, signal);
        await validateAndroidManagedExtraction(extractRoot);
        const top = await readdir(extractRoot, { withFileTypes: true });
        const payload =
          top.length === 1 && top[0]!.isDirectory() && top[0]!.name === "cmdline-tools"
            ? path.join(extractRoot, "cmdline-tools")
            : extractRoot;
        await writeFile(
          path.join(payload, ".amble-managed.json"),
          JSON.stringify({
            id: _selected.id,
            version: _selected.version,
            sha256: _selected.sha256,
            licenseTextDigest: _selected.licenseTextDigest,
          }),
        );
        const existing = await realpath(installationRoot).catch(() => null);
        if (existing && path.resolve(existing) !== installationRoot)
          throw new AndroidManagedSetupError("ANDROID_SETUP_PATH_DENIED");
        await assertOwnedDirectory(path.dirname(installationRoot));
        await rm(installationRoot, { recursive: true, force: true });
        await mkdir(path.dirname(installationRoot), { recursive: true });
        await rename(payload, installationRoot);
        await validateAndroidManagedExtraction(installationRoot);
      } finally {
        await rm(extractRoot, { recursive: true, force: true });
      }
    },
  };
  const setup = createAndroidManagedSetup({
    managedRoot: root,
    installationRoot,
    host: options.host,
    acceptance,
    filesystem: {
      realpath: async (candidate) => {
        try {
          return await realpath(candidate);
        } catch {
          return null;
        }
      },
      readFile: (candidate, maxBytes) => readOwnedText(root, candidate, maxBytes),
      exists: async (candidate) => {
        try {
          const canonical = await realpath(candidate);
          return (
            contained(root, canonical) &&
            path.resolve(canonical) === path.resolve(candidate) &&
            (await lstat(candidate)).isFile()
          );
        } catch {
          return false;
        }
      },
    },
    operations,
  });
  const install = setup.install.bind(setup);
  return {
    ...setup,
    inspectSdkPackages: () => sdkPackages.inspect(),
    installSdkPackage: (id, value, signal, onProgress) =>
      sdkPackages.install(id, value, signal, onProgress),
    inspectJdk: () => jdk.inspect(),
    installJdk: (value, signal, onProgress) => jdk.install(value, signal, onProgress),
    async managedJavaHome() {
      const state = await jdk.inspect();
      return state.state === "installed" ? state.home : undefined;
    },
    async managedSdkRoot() {
      const packages = await sdkPackages.inspect();
      return packages.length > 0 && packages.every((item) => item.state === "installed")
        ? sdkPackages.sdkRoot()
        : undefined;
    },
    async install(signal) {
      if (systemInstallLocks.has(root))
        throw new AndroidManagedSetupError("ANDROID_SETUP_UNAVAILABLE");
      systemInstallLocks.add(root);
      try {
        await install(signal);
      } finally {
        systemInstallLocks.delete(root);
      }
    },
  };
}
