import { createHash } from "node:crypto";
import path from "node:path";
import { lstat, mkdir, realpath } from "node:fs/promises";
import {
  inspectFixedArtifact,
  prepareFixedArtifact,
  type FixedArtifact,
  type PreparedFixedArtifact,
} from "../../agent-tools/tool-runtime/index.js";
import type { ManagedToolHost, ManagedToolLicenseAcceptance } from "./managed-tools.js";
import { ANDROID_JDK_LICENSE_TEXT } from "./android-jdk-license.js";

export interface ReviewedAndroidJdkPin {
  host: ManagedToolHost;
  version: "17.0.20.1+1";
  sourceUrl: string;
  sizeBytes: number;
  sha256: string;
  /** Reviewed path inside the vendor archive; macOS must point to Contents/Home. */
  homeRelativePath: string;
  licenseText: string;
  licenseTextDigest: string;
  sourceAndNoticesUrl: string;
}

export interface AndroidJdkStatus {
  state: "installed" | "missing" | "acquisition-blocked" | "unsupported";
  reason?: "review-required" | "host-unsupported" | "artifact-conflict";
  home?: string;
  offer?: {
    artifactId: string;
    version: string;
    sourceUrl: string;
    sha256: string;
    bytes: number;
    licenseText: string;
    licenseTextDigest: string;
    sourceAndNoticesUrl: string;
  };
}

export class AndroidJdkError extends Error {
  constructor(
    readonly code:
      | "ANDROID_JDK_PIN_REQUIRED"
      | "ANDROID_JDK_LICENSE_REQUIRED"
      | "ANDROID_JDK_PATH_DENIED"
      | "ANDROID_JDK_INSTALL_FAILED"
      | "ANDROID_JDK_CANCELLED",
  ) {
    super(code);
    this.name = "AndroidJdkError";
  }
}

/** Official release API asset metadata, captured 2026-09-23 without binary downloads. */
export const TEMURIN17_ASSETS = [
  {
    host: { platform: "win32", architecture: "x64" },
    assetId: 527352161,
    filename: "OpenJDK17U-jdk_x64_windows_hotspot_17.0.20.1_1.zip",
    sizeBytes: 190817615,
    sha256: "e53a79c3c3d86865bd7e787903884331068e71321714ffd44f145785affc7cb0",
  },
  {
    host: { platform: "darwin", architecture: "x64" },
    assetId: 521280558,
    filename: "OpenJDK17U-jdk_x64_mac_hotspot_17.0.20.1_1.tar.gz",
    sizeBytes: 180578248,
    sha256: "c01975da12ed4235250ff891fe8bba73a9e73037d444b269c9d0922b5dbc8e0a",
  },
  {
    host: { platform: "darwin", architecture: "arm64" },
    assetId: 523840267,
    filename: "OpenJDK17U-jdk_aarch64_mac_hotspot_17.0.20.1_1.tar.gz",
    sizeBytes: 185851019,
    sha256: "196d13ba5f10414bef7f6a05a9b3f00edacb18ebacef2b99485db9e2ee18f0e8",
  },
] as const;

/** Exact publisher hashes and archive roots/types reviewed in
 * docs/implementation/evidence/android-managed-2026-09-23/android-selected-entry-evidence-2026-09-23.json and
 * docs/implementation/evidence/android-managed-2026-09-23/temurin17-archive-entry-evidence-2026-09-23.json. */
export const ANDROID_REVIEWED_JDK_PINS: readonly ReviewedAndroidJdkPin[] = TEMURIN17_ASSETS.map(
  (asset): ReviewedAndroidJdkPin => ({
    host: asset.host,
    version: "17.0.20.1+1",
    sourceUrl: `https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.20.1%2B1/${asset.filename}`,
    sizeBytes: asset.sizeBytes,
    sha256: asset.sha256,
    homeRelativePath:
      asset.host.platform === "win32" ? "jdk-17.0.20.1+1" : "jdk-17.0.20.1+1/Contents/Home",
    licenseText: ANDROID_JDK_LICENSE_TEXT,
    licenseTextDigest: createHash("sha256").update(ANDROID_JDK_LICENSE_TEXT, "utf8").digest("hex"),
    sourceAndNoticesUrl:
      "https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.20.1%2B1",
  }),
);

const supportedHost = (host: ManagedToolHost): boolean =>
  (host.platform === "win32" && host.architecture === "x64") ||
  (host.platform === "darwin" && ["x64", "arm64"].includes(host.architecture));
const sameHost = (left: ManagedToolHost, right: ManagedToolHost): boolean =>
  left.platform === right.platform && left.architecture === right.architecture;
const safeRelative = (value: string): boolean =>
  value.length < 256 &&
  value
    .split("/")
    .every((part) => /^[A-Za-z0-9_.+-]+$/u.test(part) && part !== "." && part !== "..");

function artifactFor(pin: ReviewedAndroidJdkPin, host: ManagedToolHost): FixedArtifact {
  const reviewed = TEMURIN17_ASSETS.find((entry) => sameHost(entry.host, host));
  if (
    !supportedHost(host) ||
    !sameHost(pin.host, host) ||
    !reviewed ||
    pin.sizeBytes !== reviewed.sizeBytes ||
    pin.sha256 !== reviewed.sha256 ||
    pin.version !== "17.0.20.1+1" ||
    !/^https:\/\/github\.com\/adoptium\/temurin17-binaries\/releases\/download\/jdk-17\.0\.20\.1%2B1\/OpenJDK17U-jdk_(?:x64_windows|x64_mac|aarch64_mac)_hotspot_17\.0\.20\.1_1\.(?:zip|tar\.gz)$/u.test(
      pin.sourceUrl,
    ) ||
    !Number.isSafeInteger(pin.sizeBytes) ||
    pin.sizeBytes < 1 ||
    !/^[a-f0-9]{64}$/u.test(pin.sha256) ||
    !safeRelative(pin.homeRelativePath) ||
    pin.licenseText !== ANDROID_JDK_LICENSE_TEXT ||
    createHash("sha256").update(pin.licenseText, "utf8").digest("hex") !== pin.licenseTextDigest ||
    pin.sourceAndNoticesUrl !==
      "https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.20.1%2B1"
  )
    throw new AndroidJdkError("ANDROID_JDK_PIN_REQUIRED");
  const source = new URL(pin.sourceUrl);
  if (source.pathname.split("/").at(-1) !== reviewed.filename)
    throw new AndroidJdkError("ANDROID_JDK_PIN_REQUIRED");
  return {
    id: `android-temurin-jdk17-${host.platform}-${host.architecture}`,
    version: pin.version,
    url: pin.sourceUrl,
    sha256: pin.sha256,
    sizeBytes: pin.sizeBytes,
    format: host.platform === "win32" ? "zip" : "tar.gz",
    executableRelativePath: `${pin.homeRelativePath}/bin/${host.platform === "win32" ? "java.exe" : "java"}`,
  };
}

async function verifiedHome(
  preparedRoot: string,
  relative: string,
  host: ManagedToolHost,
): Promise<string | undefined> {
  const payload = path.join(preparedRoot, "payload");
  const home = path.join(payload, ...relative.split("/"));
  try {
    if (
      (await realpath(payload)) !== payload ||
      (await realpath(home)) !== home ||
      !(await lstat(home)).isDirectory()
    )
      return undefined;
    for (const binary of ["java", "javac"]) {
      const candidate = path.join(
        home,
        "bin",
        host.platform === "win32" ? `${binary}.exe` : binary,
      );
      if ((await realpath(candidate)) !== candidate || !(await lstat(candidate)).isFile())
        return undefined;
    }
    return home;
  } catch {
    return undefined;
  }
}

export function createAndroidJdkManager(options: {
  artifactRoot: string;
  host: ManagedToolHost;
  pin?: ReviewedAndroidJdkPin;
  inspect?: typeof inspectFixedArtifact;
  prepare?: typeof prepareFixedArtifact;
}) {
  if (!path.isAbsolute(options.artifactRoot) || options.artifactRoot.includes("\0"))
    throw new AndroidJdkError("ANDROID_JDK_PATH_DENIED");
  const root = path.resolve(options.artifactRoot);
  const inspect = options.inspect ?? inspectFixedArtifact;
  const prepare = options.prepare ?? prepareFixedArtifact;
  let active = false;
  const artifact = options.pin ? artifactFor(options.pin, options.host) : undefined;
  return {
    async inspect(): Promise<AndroidJdkStatus> {
      if (!supportedHost(options.host)) return { state: "unsupported", reason: "host-unsupported" };
      if (!options.pin || !artifact)
        return { state: "acquisition-blocked", reason: "review-required" };
      const existing = await inspect({ destination: root, artifact });
      if (existing.state === "invalid")
        return { state: "acquisition-blocked", reason: "artifact-conflict" };
      if (existing.state === "verified") {
        // The canonical fixed-artifact root is keyed by exact version and hash.
        const artifactPath = path.join(
          root,
          `${artifact.id}-${artifact.version}-${artifact.sha256}`,
        );
        const home = await verifiedHome(artifactPath, options.pin.homeRelativePath, options.host);
        if (home && existing.executable.startsWith(home + path.sep))
          return { state: "installed", home };
        return { state: "acquisition-blocked", reason: "artifact-conflict" };
      }
      return {
        state: "missing",
        offer: {
          artifactId: artifact.id,
          version: artifact.version,
          sourceUrl: artifact.url,
          sha256: artifact.sha256,
          bytes: artifact.sizeBytes,
          licenseText: options.pin.licenseText,
          licenseTextDigest: options.pin.licenseTextDigest,
          sourceAndNoticesUrl: options.pin.sourceAndNoticesUrl,
        },
      };
    },
    async install(
      acceptance: ManagedToolLicenseAcceptance,
      signal: AbortSignal,
      onProgress?: (bytes: number, total: number) => void,
    ): Promise<string> {
      if (!options.pin || !artifact) throw new AndroidJdkError("ANDROID_JDK_PIN_REQUIRED");
      if (
        !acceptance.accepted ||
        acceptance.artifactId !== artifact.id ||
        acceptance.version !== artifact.version ||
        acceptance.sourceUrl !== artifact.url ||
        acceptance.sha256 !== artifact.sha256 ||
        acceptance.licenseTextDigest !== options.pin.licenseTextDigest
      )
        throw new AndroidJdkError("ANDROID_JDK_LICENSE_REQUIRED");
      if (active) throw new AndroidJdkError("ANDROID_JDK_INSTALL_FAILED");
      active = true;
      let prepared: PreparedFixedArtifact | undefined;
      try {
        signal.throwIfAborted();
        await mkdir(root, { recursive: true, mode: 0o700 });
        if ((await realpath(root)) !== root) throw new AndroidJdkError("ANDROID_JDK_PATH_DENIED");
        signal.throwIfAborted();
        prepared = await prepare({ destination: root, artifact, signal, onProgress });
        signal.throwIfAborted();
        if (
          path.dirname(prepared.root) !== root ||
          (await realpath(prepared.root)) !== prepared.root
        )
          throw new AndroidJdkError("ANDROID_JDK_PATH_DENIED");
        const home = await verifiedHome(prepared.root, options.pin.homeRelativePath, options.host);
        if (!home) throw new AndroidJdkError("ANDROID_JDK_INSTALL_FAILED");
        signal.throwIfAborted();
        return home;
      } catch (error) {
        if (signal.aborted) throw new AndroidJdkError("ANDROID_JDK_CANCELLED");
        throw error;
      } finally {
        await prepared?.discard();
        active = false;
      }
    },
  };
}
