import path from "node:path";
import type { AndroidTargetCommandOptions, AndroidTargetRun } from "./android-target.js";
import { validWearImage, wearImagePropertiesMatch, type WearAvdImage } from "./wear-metadata.js";

const MAX_READ = 64 * 1024;
const MAX_TIMEOUT = 30 * 60_000;
const ARCHES = { x64: "x86_64", arm64: "arm64-v8a" } as const;

export type AndroidProvisionErrorCode =
  | "ANDROID_PROVISION_INVALID"
  | "ANDROID_PROVISION_UNSUPPORTED_HOST"
  | "ANDROID_PROVISION_CANCELED"
  | "ANDROID_PROVISION_FAILED"
  | "ANDROID_PROVISION_CLEANUP_FAILED";
export class AndroidProvisionError extends Error {
  constructor(readonly code: AndroidProvisionErrorCode) {
    super(code);
    this.name = "AndroidProvisionError";
  }
}
export interface AndroidProvisionFilesystem {
  realpath(path: string): Promise<string | null>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  readFile(path: string, maxBytes: number): Promise<string>;
  removeOwnedAvd?(avdDirectory: string, iniPath: string): Promise<void>;
}
export interface AndroidProvisionOptions {
  sdkRoot: string;
  managedRoot: string;
  architecture: keyof typeof ARCHES;
  /** Installed, host-selected Wear image/profile only; never supplied by a remote request. */
  wearImage?: WearAvdImage;
  commandLineToolsVersion: string;
  /** Amble-owned installed command-line tools root, outside the user SDK. */
  commandLineToolsRoot?: string;
  env?: NodeJS.ProcessEnv;
  signal: AbortSignal;
  authorize(): boolean;
  filesystem: AndroidProvisionFilesystem;
  run?: AndroidTargetRun;
  platform?: NodeJS.Platform;
  timeoutMs?: number;
}
export interface AndroidManagedAvd {
  avdName: string;
  avdHome: string;
  packagePath: string;
  created: boolean;
}

const validRoot = (value: string) => path.isAbsolute(value) && !value.includes("\0");
const contained = (root: string, candidate: string) => {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${path.sep}`);
};
function check(options: AndroidProvisionOptions): void {
  if (
    options.wearImage &&
    (!validWearImage(options.wearImage) || options.wearImage.abi !== ARCHES[options.architecture])
  )
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
  if (!["darwin", "linux", "win32"].includes(options.platform ?? process.platform))
    throw new AndroidProvisionError("ANDROID_PROVISION_UNSUPPORTED_HOST");
  if (
    !validRoot(options.sdkRoot) ||
    !validRoot(options.managedRoot) ||
    (options.commandLineToolsRoot !== undefined && !validRoot(options.commandLineToolsRoot)) ||
    (!(options.commandLineToolsVersion === "latest") &&
      !/^[0-9]+(?:\.[0-9]+){0,3}$/u.test(options.commandLineToolsVersion)) ||
    !Object.hasOwn(ARCHES, options.architecture)
  )
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
  if (
    options.timeoutMs !== undefined &&
    (!Number.isSafeInteger(options.timeoutMs) ||
      options.timeoutMs < 1 ||
      options.timeoutMs > MAX_TIMEOUT)
  )
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
}
function assertSignal(options: AndroidProvisionOptions): void {
  if (options.signal.aborted) throw new AndroidProvisionError("ANDROID_PROVISION_CANCELED");
  try {
    if (!options.authorize()) throw new AndroidProvisionError("ANDROID_PROVISION_CANCELED");
  } catch {
    throw new AndroidProvisionError("ANDROID_PROVISION_CANCELED");
  }
}
function packageMatches(xml: string, packageId: string): boolean {
  const paths = [...xml.matchAll(/path=["']([^"']+)["']/gu)].map((match) => match[1]);
  return paths.filter((value) => value === packageId).length === 1;
}
function imagePropertiesMatch(
  properties: string,
  architecture: "x86_64" | "arm64-v8a",
  wearImage?: WearAvdImage,
): boolean {
  if (wearImage) return wearImagePropertiesMatch(properties, wearImage);
  const lines = properties.split(/\r?\n/u);
  const exact = (key: string, expected: string) =>
    lines.filter((line) => line.startsWith(`${key}=`)).length === 1 &&
    lines.includes(`${key}=${expected}`);
  return (
    exact("Pkg.Revision", "7") &&
    exact("AndroidVersion.ApiLevel", "36") &&
    exact("SystemImage.TagId", "google_apis") &&
    exact("SystemImage.Abi", architecture)
  );
}
async function validateCommandTools(
  fs: AndroidProvisionFilesystem,
  sdkRoot: string,
  version: string,
  commandLineToolsRoot?: string,
): Promise<void> {
  if (version !== "latest") return;
  const root = commandLineToolsRoot ?? path.join(sdkRoot, "cmdline-tools", version);
  const canonical = await fs.realpath(root);
  const expected = path.resolve(root);
  if (!canonical || path.resolve(canonical) !== expected)
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
  const properties = await fs.readFile(path.join(root, "source.properties"), MAX_READ).catch(() => {
    throw new AndroidProvisionError("ANDROID_PROVISION_FAILED");
  });
  const match = properties.match(/^Pkg\.Revision=([0-9]+(?:\.[0-9]+){0,3})$/mu);
  if (!match) throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
}
function assertContainedPaths(
  managedRoot: string,
  avdRoot: string | null,
  avdHome: string | null,
  iniPath: string | null,
  configPath: string | null,
): void {
  if (
    !managedRoot ||
    !avdRoot ||
    !avdHome ||
    !iniPath ||
    !configPath ||
    !contained(managedRoot, avdRoot) ||
    !contained(avdRoot, avdHome) ||
    !contained(avdRoot, iniPath) ||
    !contained(avdHome, configPath)
  )
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
}
function exactLines(text: string, prefix: string, expected: string): boolean {
  const lines = text.split(/\r?\n/u).filter(Boolean);
  return (
    lines.filter((line) => line.startsWith(prefix)).length === 1 &&
    lines.find((line) => line.startsWith(prefix)) === expected
  );
}
function imageMatches(text: string, imagePath: string): boolean {
  const lines = text.split(/\r?\n/u).filter((line) => line.startsWith("image.sysdir.1="));
  if (lines.length !== 1) return false;
  const value = lines[0]!
    .slice("image.sysdir.1=".length)
    .replaceAll("\\", "/")
    .replace(/\/+$/u, "");
  return value === imagePath.replaceAll("\\", "/").replace(/\/+$/u, "");
}
async function requireExactPath(fs: AndroidProvisionFilesystem, candidate: string): Promise<void> {
  const canonical = await fs.realpath(candidate);
  if (!canonical || path.resolve(canonical) !== path.resolve(candidate))
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
}
async function validateExisting(
  fs: AndroidProvisionFilesystem,
  avdHome: string,
  iniPath: string,
  imagePath: string,
  deviceProfile?: string,
): Promise<void> {
  const config = await fs.readFile(path.join(avdHome, "config.ini"), MAX_READ).catch(() => {
    throw new AndroidProvisionError("ANDROID_PROVISION_FAILED");
  });
  const ini = await fs.readFile(iniPath, MAX_READ).catch(() => {
    throw new AndroidProvisionError("ANDROID_PROVISION_FAILED");
  });
  if (!imageMatches(config, imagePath) || !exactLines(ini, "path=", `path=${avdHome}`))
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
  if (deviceProfile && !exactLines(config, "hw.device.name=", `hw.device.name=${deviceProfile}`))
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
}
async function createAvd(
  input: AndroidProvisionOptions,
  fs: AndroidProvisionFilesystem,
  sdkRoot: string,
  managedRoot: string,
  avdRoot: string,
  avdHome: string,
  iniPath: string,
  avdName: string,
  packageId: string,
  packageRelative: string,
): Promise<void> {
  const run =
    input.run ??
    ((executable, args, commandOptions) =>
      import("./command.js").then(({ runNativeCommand }) =>
        runNativeCommand(executable, args, commandOptions),
      ));
  const suffix = (input.platform ?? process.platform) === "win32" ? ".bat" : "";
  const commandToolsRoot =
    input.commandLineToolsRoot ??
    path.join(sdkRoot, "cmdline-tools", input.commandLineToolsVersion);
  const executable = path.join(commandToolsRoot, "bin", `avdmanager${suffix}`);
  const env = {
    ...input.env,
    ANDROID_HOME: sdkRoot,
    ANDROID_SDK_ROOT: sdkRoot,
    ANDROID_AVD_HOME: avdRoot,
  };
  const commandOptions: AndroidTargetCommandOptions = {
    cwd: managedRoot,
    env,
    signal: input.signal,
    timeoutMs: input.timeoutMs ?? 30_000,
    maxOutputBytes: MAX_READ,
  };
  try {
    const result = await run(
      executable,
      [
        "create",
        "avd",
        "--name",
        avdName,
        "--package",
        packageId,
        "--path",
        avdHome,
        "--device",
        input.wearImage?.deviceProfile ?? "pixel",
      ],
      commandOptions,
    );
    if (result.exitCode !== 0) throw new Error();
    for (const candidate of [avdRoot, avdHome, iniPath, path.join(avdHome, "config.ini")])
      await requireExactPath(fs, candidate);
    await validateExisting(fs, avdHome, iniPath, packageRelative, input.wearImage?.deviceProfile);
  } catch {
    if (fs.removeOwnedAvd) {
      try {
        await fs.removeOwnedAvd(avdHome, iniPath);
      } catch {
        throw new AndroidProvisionError("ANDROID_PROVISION_CLEANUP_FAILED");
      }
    }
    throw new AndroidProvisionError(
      input.signal.aborted ? "ANDROID_PROVISION_CANCELED" : "ANDROID_PROVISION_FAILED",
    );
  }
}

function imagePlan(input: AndroidProvisionOptions) {
  const arch = ARCHES[input.architecture];
  const platformId = input.wearImage?.platformId ?? "android-36";
  const tag = input.wearImage ? "android-wear" : "google_apis";
  return {
    arch,
    packageId: `system-images;${platformId};${tag};${arch}`,
    packageRelative: path.join("system-images", platformId, tag, arch),
    avdName: input.wearImage
      ? `Amble-wear-${platformId}-${input.architecture}-${input.wearImage.deviceProfile}`
      : `Amble-android36-google-apis-${input.architecture}`,
    deviceProfile: input.wearImage?.deviceProfile,
  };
}

async function validateInstalledPackage(
  fs: AndroidProvisionFilesystem,
  packagePath: string,
  packageId: string,
  arch: "x86_64" | "arm64-v8a",
  wearImage?: WearAvdImage,
) {
  const hasPackageXml = await fs.exists(path.join(packagePath, "package.xml"));
  const metadataPath = path.join(packagePath, hasPackageXml ? "package.xml" : "source.properties");
  await requireExactPath(fs, metadataPath);
  const metadata = await fs.readFile(metadataPath, MAX_READ).catch(() => {
    throw new AndroidProvisionError("ANDROID_PROVISION_FAILED");
  });
  if (
    hasPackageXml
      ? !packageMatches(metadata, packageId)
      : !imagePropertiesMatch(metadata, arch, wearImage)
  )
    throw new AndroidProvisionError("ANDROID_PROVISION_FAILED");
  if (wearImage && hasPackageXml) {
    const propertiesPath = path.join(packagePath, "source.properties");
    await requireExactPath(fs, propertiesPath);
    if (!wearImagePropertiesMatch(await fs.readFile(propertiesPath, MAX_READ), wearImage))
      throw new AndroidProvisionError("ANDROID_PROVISION_FAILED");
  }
}

export async function provisionManagedAndroidAvd(
  options: AndroidProvisionOptions,
): Promise<AndroidManagedAvd> {
  const input = Object.freeze({
    ...options,
    env: { ...options.env },
    architecture: options.architecture,
    commandLineToolsVersion: options.commandLineToolsVersion,
    wearImage: options.wearImage ? Object.freeze({ ...options.wearImage }) : undefined,
  });
  check(input);
  assertSignal(input);
  const sdkRoot = path.resolve(input.sdkRoot);
  const managedRoot = path.resolve(input.managedRoot);
  const { arch, packageId, packageRelative, avdName, deviceProfile } = imagePlan(input);
  const packagePath = path.join(sdkRoot, packageRelative);
  const avdRoot = path.join(managedRoot, "avd-v1");
  const avdHome = path.join(avdRoot, `${avdName}.avd`);
  const iniPath = path.join(avdRoot, `${avdName}.ini`);
  if (
    !contained(sdkRoot, packagePath) ||
    !contained(managedRoot, avdRoot) ||
    !contained(avdRoot, avdHome)
  )
    throw new AndroidProvisionError("ANDROID_PROVISION_INVALID");
  const sourceFs = options.filesystem;
  const fs: AndroidProvisionFilesystem = {
    realpath: sourceFs.realpath.bind(sourceFs),
    exists: sourceFs.exists.bind(sourceFs),
    mkdir: sourceFs.mkdir.bind(sourceFs),
    readFile: sourceFs.readFile.bind(sourceFs),
    removeOwnedAvd: sourceFs.removeOwnedAvd?.bind(sourceFs),
  };
  const realpath = fs.realpath;
  const exists = fs.exists;
  const mkdir = fs.mkdir;
  await validateCommandTools(
    fs,
    sdkRoot,
    input.commandLineToolsVersion,
    input.commandLineToolsRoot,
  );
  const managedCanonical = await realpath(managedRoot);
  const sdkCanonical = await realpath(sdkRoot);
  const packageCanonical = await realpath(packagePath);
  const commandToolsRoot =
    input.commandLineToolsRoot ??
    path.join(sdkRoot, "cmdline-tools", input.commandLineToolsVersion);
  const commandToolsCanonical = await realpath(commandToolsRoot);
  if (
    !managedCanonical ||
    !sdkCanonical ||
    !packageCanonical ||
    !commandToolsCanonical ||
    !contained(managedCanonical, avdRoot) ||
    !contained(sdkCanonical, packageCanonical) ||
    path.resolve(commandToolsCanonical) !== path.resolve(commandToolsRoot) ||
    (!(await exists(path.join(packagePath, "package.xml"))) &&
      !(await exists(path.join(packagePath, "source.properties"))))
  )
    throw new AndroidProvisionError("ANDROID_PROVISION_FAILED");
  await validateInstalledPackage(fs, packagePath, packageId, arch, input.wearImage);
  await mkdir(avdRoot);
  await requireExactPath(fs, avdRoot);
  assertSignal(input);
  const existing = (await exists(avdHome)) || (await exists(iniPath));
  let created = false;
  if (existing) {
    const avdRootCanonical = await realpath(avdRoot);
    const avdCanonical = await realpath(avdHome);
    const iniCanonical = await realpath(iniPath);
    const configCanonical = await realpath(path.join(avdHome, "config.ini"));
    assertContainedPaths(
      managedCanonical,
      avdRootCanonical,
      avdCanonical,
      iniCanonical,
      configCanonical,
    );
    const imagePath = packageRelative.replaceAll(path.sep, "/");
    await validateExisting(fs, avdHome, iniPath, imagePath, deviceProfile);
  } else {
    created = true;
    await createAvd(
      input,
      fs,
      sdkRoot,
      managedRoot,
      avdRoot,
      avdHome,
      iniPath,
      avdName,
      packageId,
      packageRelative,
    );
  }
  assertSignal(input);
  return { avdName, avdHome: avdRoot, packagePath, created };
}
