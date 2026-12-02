import path from "node:path";
import {
  chmod,
  cp,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import {
  prepareFixedArtifact,
  type FixedArtifact,
  type PreparedFixedArtifact,
} from "../../agent-tools/tool-runtime/index.js";
import { ANDROID_SDK_LICENSE_TEXT } from "./android-tool-manifests.js";
import { ANDROID_ARM_DBT_LICENSE_TEXT } from "./android-arm-license.js";
import {
  androidSdkPackagesForHost,
  type AndroidSdkPackageMetadata,
  type AndroidSdkPackageSelection,
} from "./android-sdk-catalog.js";
import type { ManagedToolHost, ManagedToolLicenseAcceptance } from "./managed-tools.js";

export type AndroidSdkPackageState =
  | "installed"
  | "missing"
  | "acquisition-blocked"
  | "unsupported";
export interface AndroidSdkPackageStatus {
  id: string;
  revision: string;
  licenseId: AndroidSdkPackageMetadata["licenseId"];
  bytes: number | null;
  state: AndroidSdkPackageState;
  reason?:
    | "sha256-unavailable"
    | "artifact-review-required"
    | "license-review-required"
    | "host-unsupported"
    | "architecture-unverified"
    | "existing-install-conflict";
  offer?: {
    artifactId: string;
    version: string;
    sourceUrl: string;
    sha256: string;
    licenseTextDigest: string;
    licenseText: string;
  };
}

/** A pin is reviewed separately from Google's metadata-only SHA-1 record. */
export interface ReviewedAndroidSdkPin {
  packageId: string;
  revision: string;
  sourceUrl: string;
  sizeBytes: number;
  sha256: string;
  archiveRoot: string;
  markerRelativePath: string;
  licenseId: "android-sdk-license" | "android-sdk-arm-dbt-license";
  licenseText: string;
  licenseTextDigest: string;
  /** Independently reviewed hosts when Google's archive architecture is unspecified. */
  supportedHosts: readonly { platform: NodeJS.Platform; architecture: NodeJS.Architecture }[];
}

/** Exact archive roots, Pkg.Revision, executable CPU headers and image ABI were
 * reviewed in docs/implementation/evidence/android-managed-2026-09-23/android-selected-entry-evidence-2026-09-23.json. The
 * full archive hashes are in docs/implementation/evidence/android-managed-2026-09-23/android-sdk-archive-hashes-2026-09-23.json.
 * Google's null hostArch is not treated as universal without this entry review. */
export const ANDROID_REVIEWED_SDK_PINS: readonly ReviewedAndroidSdkPin[] = [
  {
    packageId: "platforms;android-36",
    revision: "2",
    sourceUrl: "https://dl.google.com/android/repository/platform-36_r02.zip",
    sizeBytes: 65878410,
    sha256: "37607369a28c5b640b3a7998868d45898ebcb777565a0e85f9acf36f29631d2e",
    archiveRoot: "android-36",
    markerRelativePath: "android-36/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [
      { platform: "win32", architecture: "x64" },
      { platform: "darwin", architecture: "x64" },
      { platform: "darwin", architecture: "arm64" },
    ],
  },
  {
    packageId: "build-tools;36.0.0",
    revision: "36.0.0",
    sourceUrl: "https://dl.google.com/android/repository/build-tools_r36_windows.zip",
    sizeBytes: 58699878,
    sha256: "aa1095cb14d83e483818a748a2c06faaeb8e601561b06a356a119a1b2ca280d3",
    archiveRoot: "android-16",
    markerRelativePath: "android-16/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [{ platform: "win32", architecture: "x64" }],
  },
  {
    packageId: "build-tools;36.0.0",
    revision: "36.0.0",
    sourceUrl: "https://dl.google.com/android/repository/build-tools_r36_macosx.zip",
    sizeBytes: 79121749,
    sha256: "04e7f3a72044de4926fa038fa0e251a37bba1e1c3fb8beab6f8401bfd9eb4bf3",
    archiveRoot: "android-16",
    markerRelativePath: "android-16/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [
      { platform: "darwin", architecture: "x64" },
      { platform: "darwin", architecture: "arm64" },
    ],
  },
  {
    packageId: "platform-tools",
    revision: "37.0.1",
    sourceUrl: "https://dl.google.com/android/repository/platform-tools_r37.0.1-win.zip",
    sizeBytes: 8044989,
    sha256: "45f4d63113e895ebde0c90f194099a4676b6ac653bd28d54314a9e022bbc1a99",
    archiveRoot: "platform-tools",
    markerRelativePath: "platform-tools/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [{ platform: "win32", architecture: "x64" }],
  },
  {
    packageId: "platform-tools",
    revision: "37.0.1",
    sourceUrl: "https://dl.google.com/android/repository/platform-tools_r37.0.1-darwin.zip",
    sizeBytes: 16110554,
    sha256: "ee39ad5967e95c2a07f04dbcbde96b1a0c916ba376096db5d2f498b7727a5d1d",
    archiveRoot: "platform-tools",
    markerRelativePath: "platform-tools/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [
      { platform: "darwin", architecture: "x64" },
      { platform: "darwin", architecture: "arm64" },
    ],
  },
  {
    packageId: "system-images;android-36;google_apis;x86_64",
    revision: "7",
    sourceUrl: "https://dl.google.com/android/repository/sys-img/google_apis/x86_64-36_r07.zip",
    sizeBytes: 1895447397,
    sha256: "b1bb0769d0bed7698e61f203d7dc9bf6e7c37cd01a39d0d8788a11186bc78160",
    archiveRoot: "x86_64",
    markerRelativePath: "x86_64/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [
      { platform: "win32", architecture: "x64" },
      { platform: "darwin", architecture: "x64" },
    ],
  },
  {
    packageId: "system-images;android-36;google_apis;arm64-v8a",
    revision: "7",
    sourceUrl: "https://dl.google.com/android/repository/sys-img/google_apis/arm64-v8a-36_r07.zip",
    sizeBytes: 1872691175,
    sha256: "fb47d861d6f87230ee0fe70f610d579935ca77f41a0eefbf391595d3dc4b5ee2",
    archiveRoot: "arm64-v8a",
    markerRelativePath: "arm64-v8a/source.properties",
    licenseId: "android-sdk-arm-dbt-license",
    licenseText: ANDROID_ARM_DBT_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_ARM_DBT_LICENSE_TEXT).digest("hex"),
    supportedHosts: [{ platform: "darwin", architecture: "arm64" }],
  },
  {
    packageId: "emulator",
    revision: "37.1.11",
    sourceUrl: "https://dl.google.com/android/repository/emulator-windows_x64-15917651.zip",
    sizeBytes: 441926448,
    sha256: "5ff441f3b12ace9b13e9cf96fb0007d233967718652a8110705e995ac47bfeb7",
    archiveRoot: "emulator",
    markerRelativePath: "emulator/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [{ platform: "win32", architecture: "x64" }],
  },
  {
    packageId: "emulator",
    revision: "37.1.11",
    sourceUrl: "https://dl.google.com/android/repository/emulator-darwin_x64-15917651.zip",
    sizeBytes: 465773989,
    sha256: "c1a3890f95b8868198918fad05ffca16fa20404d93547ba545ff5a5867ee7005",
    archiveRoot: "emulator",
    markerRelativePath: "emulator/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [{ platform: "darwin", architecture: "x64" }],
  },
  {
    packageId: "emulator",
    revision: "37.1.11",
    sourceUrl: "https://dl.google.com/android/repository/emulator-darwin_aarch64-15917651.zip",
    sizeBytes: 394555844,
    sha256: "22530de9363f34ea945ecb5cad74523abd4b615f27f3c1a9899efb183ea9e144",
    archiveRoot: "emulator",
    markerRelativePath: "emulator/source.properties",
    licenseId: "android-sdk-license",
    licenseText: ANDROID_SDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_SDK_LICENSE_TEXT).digest("hex"),
    supportedHosts: [{ platform: "darwin", architecture: "arm64" }],
  },
];

export class AndroidSdkPackageError extends Error {
  constructor(
    readonly code:
      | "ANDROID_SDK_PIN_REQUIRED"
      | "ANDROID_SDK_LICENSE_REQUIRED"
      | "ANDROID_SDK_PATH_DENIED"
      | "ANDROID_SDK_DISK_FULL"
      | "ANDROID_SDK_INSTALL_FAILED"
      | "ANDROID_SDK_CANCELLED",
  ) {
    super(code);
    this.name = "AndroidSdkPackageError";
  }
}

const packageRelative = (id: string): string => {
  const parts = id.split(";");
  if (!parts.length || parts.some((part) => !/^[A-Za-z0-9_.-]+$/u.test(part)))
    throw new AndroidSdkPackageError("ANDROID_SDK_PATH_DENIED");
  return path.join(...parts);
};
const inside = (root: string, candidate: string): boolean => {
  const relative = path.relative(root, candidate);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};
const sha256 = /^[a-f0-9]{64}$/u;
const recognizedLicense = (
  selection: AndroidSdkPackageSelection,
  pin: ReviewedAndroidSdkPin,
): boolean =>
  pin.licenseId === selection.metadata.licenseId &&
  pin.licenseText ===
    (pin.licenseId === "android-sdk-license"
      ? ANDROID_SDK_LICENSE_TEXT
      : ANDROID_ARM_DBT_LICENSE_TEXT) &&
  createHash("sha256").update(pin.licenseText, "utf8").digest("hex") === pin.licenseTextDigest;

function artifactFor(
  selection: AndroidSdkPackageSelection,
  pin: ReviewedAndroidSdkPin,
  host: ManagedToolHost,
): FixedArtifact {
  if (
    !selection.archive ||
    !pin.supportedHosts.some(
      (candidate) =>
        candidate.platform === host.platform && candidate.architecture === host.architecture,
    ) ||
    pin.packageId !== selection.metadata.id ||
    pin.revision !== selection.metadata.revision ||
    pin.sourceUrl !== selection.archive.url ||
    pin.sizeBytes !== selection.archive.sizeBytes ||
    pin.sha256 !== selection.archive.sha256 ||
    !sha256.test(pin.sha256) ||
    !recognizedLicense(selection, pin)
  )
    throw new AndroidSdkPackageError("ANDROID_SDK_PIN_REQUIRED");
  const marker = pin.markerRelativePath.replaceAll("\\", "/");
  const archiveRoot = pin.archiveRoot.replaceAll("\\", "/");
  const safe = (value: string) =>
    value.length <= 256 &&
    value
      .split("/")
      .every((part) => /^[A-Za-z0-9_.-]+$/u.test(part) && part !== "." && part !== "..");
  if (!safe(marker) || !safe(archiveRoot))
    throw new AndroidSdkPackageError("ANDROID_SDK_PIN_REQUIRED");
  return {
    id: `android-sdk-${selection.metadata.id.replaceAll(";", "-").replaceAll("_", "-")}`.toLowerCase(),
    version: selection.metadata.revision,
    url: pin.sourceUrl,
    sha256: pin.sha256,
    sizeBytes: pin.sizeBytes,
    format: "zip",
    executableRelativePath: marker,
    maxExpandedBytes: Math.min(16 * 1024 ** 3, Math.max(pin.sizeBytes * 8, 2 * 1024 ** 3)),
  };
}

const expectedFiles = (id: string, platform: NodeJS.Platform): readonly string[] => {
  if (id.startsWith("platforms;")) return ["android.jar", "source.properties"];
  if (id.startsWith("build-tools;"))
    return [platform === "win32" ? "aapt.exe" : "aapt", "source.properties"];
  if (id === "platform-tools")
    return [platform === "win32" ? "adb.exe" : "adb", "source.properties"];
  if (id === "emulator")
    return [platform === "win32" ? "emulator.exe" : "emulator", "source.properties"];
  return ["source.properties", "system.img"];
};

async function inspectedDirectory(
  directory: string,
  id: string,
  revision: string,
  platform: NodeJS.Platform,
): Promise<boolean> {
  try {
    const canonical = await realpath(directory);
    if (canonical !== directory || !(await lstat(directory)).isDirectory()) return false;
    const properties = await readFile(path.join(directory, "source.properties"), "utf8");
    if (Buffer.byteLength(properties, "utf8") > 64 * 1024) return false;
    const revisions = [...properties.matchAll(/^Pkg\.Revision=(.+)$/gmu)].map((match) =>
      match[1]?.trim(),
    );
    if (revisions.length !== 1 || revisions[0] !== revision) return false;
    for (const item of expectedFiles(id, platform)) {
      const candidate = path.join(directory, item);
      if ((await realpath(candidate)) !== candidate || !(await lstat(candidate)).isFile())
        return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function inspectedPackage(
  root: string,
  selection: AndroidSdkPackageSelection,
  platform: NodeJS.Platform,
  pin: ReviewedAndroidSdkPin,
): Promise<boolean> {
  const directory = path.join(root, packageRelative(selection.metadata.id));
  if (
    !inside(root, directory) ||
    !(await inspectedDirectory(
      directory,
      selection.metadata.id,
      selection.metadata.revision,
      platform,
    ))
  )
    return false;
  try {
    const receiptPath = path.join(directory, ".amble-managed.json");
    if ((await realpath(receiptPath)) !== receiptPath || (await lstat(receiptPath)).size > 4096)
      return false;
    const receipt = JSON.parse(await readFile(receiptPath, "utf8")) as Record<string, unknown>;
    return (
      receipt.id === selection.metadata.id &&
      receipt.revision === pin.revision &&
      receipt.sha256 === pin.sha256 &&
      receipt.licenseTextDigest === pin.licenseTextDigest
    );
  } catch {
    return false;
  }
}

async function requireRegularTree(root: string, platform: NodeJS.Platform): Promise<void> {
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink() || (!entry.isDirectory() && !entry.isFile()))
        throw new AndroidSdkPackageError("ANDROID_SDK_PATH_DENIED");
      const candidate = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(candidate);
      else if (platform !== "win32") await chmod(candidate, 0o755);
    }
  };
  await visit(root);
}

export function createAndroidSdkPackageManager(options: {
  sdkRoot: string;
  artifactRoot: string;
  host: ManagedToolHost;
  /** Host-specific reviewed pins; absence keeps acquisition blocked. */
  pins?: readonly ReviewedAndroidSdkPin[];
  prepare?: (input: Parameters<typeof prepareFixedArtifact>[0]) => Promise<PreparedFixedArtifact>;
}) {
  if (
    !path.isAbsolute(options.sdkRoot) ||
    !path.isAbsolute(options.artifactRoot) ||
    options.sdkRoot.includes("\0") ||
    options.artifactRoot.includes("\0")
  )
    throw new AndroidSdkPackageError("ANDROID_SDK_PATH_DENIED");
  const sdkRoot = path.resolve(options.sdkRoot);
  const artifactRoot = path.resolve(options.artifactRoot);
  const selections = androidSdkPackagesForHost(options.host);
  const pins = new Map(
    (options.pins ?? [])
      .filter((pin) =>
        pin.supportedHosts.some(
          (host) =>
            host.platform === options.host.platform &&
            host.architecture === options.host.architecture,
        ),
      )
      .map((pin) => [pin.packageId, pin]),
  );
  const prepare = options.prepare ?? prepareFixedArtifact;
  const active = new Set<string>();
  const selectionFor = (id: string) => selections.find((item) => item.metadata.id === id);
  return {
    sdkRoot: () => sdkRoot,
    async inspect(): Promise<readonly AndroidSdkPackageStatus[]> {
      const result: AndroidSdkPackageStatus[] = [];
      for (const item of selections) {
        const pin = pins.get(item.metadata.id);
        let artifact: FixedArtifact | undefined;
        if (pin) {
          try {
            artifact = artifactFor(item, pin, options.host);
          } catch {
            /* keep disabled */
          }
        }
        const installed =
          artifact && pin
            ? await inspectedPackage(sdkRoot, item, options.host.platform, pin)
            : false;
        const target = path.join(sdkRoot, packageRelative(item.metadata.id));
        const occupied = await lstat(target).then(
          () => true,
          () => false,
        );
        let reason: AndroidSdkPackageStatus["reason"];
        if (!item.archive) reason = "host-unsupported";
        else if (
          item.metadata.licenseId === "android-sdk-arm-dbt-license" &&
          !pins.has(item.metadata.id)
        )
          reason = "license-review-required";
        else if (!pin || !artifact)
          reason = item.archive.sha256 ? "artifact-review-required" : "sha256-unavailable";
        else if (occupied && !installed) reason = "existing-install-conflict";
        else if (
          !pin.supportedHosts.some(
            (host) =>
              host.platform === options.host.platform &&
              host.architecture === options.host.architecture,
          )
        )
          reason = "architecture-unverified";
        result.push({
          id: item.metadata.id,
          revision: item.metadata.revision,
          licenseId: item.metadata.licenseId,
          bytes: item.archive?.sizeBytes ?? null,
          state: installed
            ? "installed"
            : !item.archive
              ? "unsupported"
              : reason
                ? "acquisition-blocked"
                : "missing",
          ...(installed || !reason ? {} : { reason }),
          ...(!installed && artifact && pin
            ? {
                offer: {
                  artifactId: artifact.id,
                  version: artifact.version,
                  sourceUrl: artifact.url,
                  sha256: artifact.sha256,
                  licenseTextDigest: pin.licenseTextDigest,
                  licenseText: pin.licenseText,
                },
              }
            : {}),
        });
      }
      return result;
    },
    async install(
      id: string,
      acceptance: ManagedToolLicenseAcceptance,
      signal: AbortSignal,
      onProgress?: (bytes: number, total: number) => void,
    ): Promise<void> {
      const selection = selectionFor(id);
      const pin = pins.get(id);
      if (!selection || !pin) throw new AndroidSdkPackageError("ANDROID_SDK_PIN_REQUIRED");
      const artifact = artifactFor(selection, pin, options.host);
      if (
        !acceptance.accepted ||
        acceptance.artifactId !== artifact.id ||
        acceptance.version !== artifact.version ||
        acceptance.sourceUrl !== artifact.url ||
        acceptance.sha256 !== artifact.sha256 ||
        acceptance.licenseTextDigest !== pin.licenseTextDigest
      )
        throw new AndroidSdkPackageError("ANDROID_SDK_LICENSE_REQUIRED");
      if (active.has(id)) throw new AndroidSdkPackageError("ANDROID_SDK_INSTALL_FAILED");
      active.add(id);
      try {
        signal.throwIfAborted();
        if (await inspectedPackage(sdkRoot, selection, options.host.platform, pin)) return;
        const target = path.join(sdkRoot, packageRelative(id));
        try {
          await lstat(target);
          throw new AndroidSdkPackageError("ANDROID_SDK_PATH_DENIED");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
        await mkdir(sdkRoot, { recursive: true, mode: 0o700 });
        if ((await realpath(sdkRoot)) !== sdkRoot)
          throw new AndroidSdkPackageError("ANDROID_SDK_PATH_DENIED");
        const prepared = await prepare({ destination: artifactRoot, artifact, signal, onProgress });
        const source = path.resolve(prepared.root, "payload", pin.archiveRoot);
        if (
          !inside(path.join(prepared.root, "payload"), source) ||
          (await realpath(source)) !== source
        )
          throw new AndroidSdkPackageError("ANDROID_SDK_PATH_DENIED");
        const staging = path.join(sdkRoot, `.package-${randomUUID()}.staging`);
        try {
          await cp(source, staging, { recursive: true, force: false, errorOnExist: true });
          signal.throwIfAborted();
          await requireRegularTree(staging, options.host.platform);
          if (!(await inspectedDirectory(staging, id, pin.revision, options.host.platform)))
            throw new AndroidSdkPackageError("ANDROID_SDK_INSTALL_FAILED");
          await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
          if ((await realpath(path.dirname(target))) !== path.dirname(target))
            throw new AndroidSdkPackageError("ANDROID_SDK_PATH_DENIED");
          if (await realpath(target).catch(() => null))
            throw new AndroidSdkPackageError("ANDROID_SDK_PATH_DENIED");
          await writeFile(
            path.join(staging, ".amble-managed.json"),
            JSON.stringify({
              id,
              revision: pin.revision,
              sha256: pin.sha256,
              licenseTextDigest: pin.licenseTextDigest,
            }),
            { flag: "wx", mode: 0o600 },
          );
          await rename(staging, target);
        } finally {
          await rm(staging, { recursive: true, force: true });
          await prepared.discard();
        }
      } catch (error) {
        if (signal.aborted) throw new AndroidSdkPackageError("ANDROID_SDK_CANCELLED");
        if (error instanceof AndroidSdkPackageError) throw error;
        if ((error as NodeJS.ErrnoException).code === "ENOSPC")
          throw new AndroidSdkPackageError("ANDROID_SDK_DISK_FULL");
        throw new AndroidSdkPackageError("ANDROID_SDK_INSTALL_FAILED");
      } finally {
        active.delete(id);
      }
    },
  };
}
