// Modified by Amble Contributors. See app/MODIFICATIONS.md.
const fs = require("fs");
const crypto = require("crypto");
const path = require("path");
const { applyMacPermissionDescriptions } = require("./mac-permissions.cjs");
const { configureMacDevelopmentToolsDmg } = require("./development-tools/index.cjs");
const { publicMarketplaceConfig } = require("./build-account-public-config.cjs");
const { assertProductDisplayName } = require("./product-display-name.cjs");

// Shared denylist rules used by the standalone payload guard and the root
// audit-release-payload checker. Kept in one CJS module so the build hook can
// require it without loading ESM. Resolves to <repo>/scripts/lib.
const { scanArchiveEntries } = require("../../../../scripts/lib/packaged-personal-data.cjs");
const {
  assertNativeSpeechPayload,
  auditNativeSpeechPayload,
} = require("../../../../scripts/lib/native-speech-license.cjs");
const {
  isPendingTarget,
} = require("../../server/src/server/speech/providers/local/sherpa/native-runtime/check-package.cjs");

/** Whether the pinned speech descriptor lists this target without having qualified it. */
function isPendingSpeechTarget(target) {
  const descriptor = JSON.parse(
    fs.readFileSync(
      path.join(
        __dirname,
        "../../server/src/server/speech/providers/local/sherpa/native-runtime/source.json",
      ),
      "utf8",
    ),
  );
  return isPendingTarget(descriptor, target);
}

const { smokePackagedDesktopApp } = require("../e2e/packaged-app-smoke.js");
const { smokePackagedImages } = require("../e2e/packaged-image-smoke.js");

const { installLinuxLauncher, routeLinuxFusesToBinary } = require("./linux-sandbox");
const {
  waitForWindowsExecutableRelease,
  routeWindowsExecutableWrites,
} = require("./windows-executable-ready.cjs");

// electron-builder arch enum → Node.js arch string
const ARCH_MAP = { 0: "ia32", 1: "x64", 2: "armv7l", 3: "arm64", 4: "universal" };

const RIPGREP_PLATFORM_DIR = {
  darwin: { arm64: "arm64-darwin", x64: "x64-darwin" },
  linux: { arm64: "arm64-linux", x64: "x64-linux" },
  win32: { arm64: "arm64-win32", x64: "x64-win32" },
};

const LEGAL_FILES = new Set([
  "third-party-notices.txt",
  "PASEO-LICENSE.txt",
  "OpenDots-LICENSE.txt",
  "Orca-LICENSE.txt",
  "expo-two-way-audio-LICENSE.txt",
  "astro-LICENSE.txt",
  "DeskPad-LICENSE.txt",
  "HeadTTS-English-LICENSE.txt",
  "CMUdict-NOTICE.txt",
  "third-party-notices.generated.txt",
  "manifest.json",
]);

function rmSafe(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

function pruneChildrenExcept(parent, keep) {
  if (!fs.existsSync(parent)) return;
  for (const entry of fs.readdirSync(parent)) {
    if (!keep.has(entry)) {
      rmSafe(path.join(parent, entry));
    }
  }
}

function pruneClaudeAgentSdk(nodeModules, platform, arch) {
  const keepName = RIPGREP_PLATFORM_DIR[platform]?.[arch];
  const roots = [nodeModules, path.join(nodeModules, "@getpaseo", "server", "node_modules")];

  for (const root of roots) {
    const vendorRoot = path.join(root, "@anthropic-ai", "claude-agent-sdk", "vendor");
    if (keepName) {
      pruneChildrenExcept(path.join(vendorRoot, "ripgrep"), new Set(["COPYING", keepName]));
      pruneChildrenExcept(path.join(vendorRoot, "tree-sitter-bash"), new Set([keepName]));
    }

    // SDK ≥0.2.113 ships per-platform Claude Code binaries via optionalDependencies
    // (~210 MB each). Amble requires user-installed `claude` on PATH, matching how
    // Codex/OpenCode are integrated, so drop every bundled copy.
    const anthropicDir = path.join(root, "@anthropic-ai");
    if (fs.existsSync(anthropicDir)) {
      for (const entry of fs.readdirSync(anthropicDir)) {
        if (entry.startsWith("claude-agent-sdk-")) {
          rmSafe(path.join(anthropicDir, entry));
        }
      }
    }
  }
}

function pruneNodePty(nodeModules, platform, arch) {
  const prebuilds = path.join(nodeModules, "node-pty", "prebuilds");
  pruneChildrenExcept(prebuilds, new Set([`${platform}-${arch}`]));

  if (platform !== "win32") {
    rmSafe(path.join(nodeModules, "node-pty", "third_party"));
  }
}

function pruneSharpLibvips(nodeModules, platform, arch) {
  const prefix = `sharp-libvips-${platform}-${arch}`;
  const imgDir = path.join(nodeModules, "@img");
  if (!fs.existsSync(imgDir)) return;

  for (const entry of fs.readdirSync(imgDir)) {
    if (
      entry.startsWith("sharp-") &&
      entry !== prefix &&
      !entry.startsWith(`sharp-${platform}-${arch}`)
    ) {
      rmSafe(path.join(imgDir, entry));
    }
  }
}

// Modified by Amble (2026-11-07, perf): onnxruntime-node ships a binding for every platform
// and architecture (294 MB). asarUnpack keeps whole bin/ so it stays target-agnostic; the
// slice this target loads (bin/napi-v6/<platform>/<arch>) is the only one kept. The
// architecture is also cut at file selection (electron-builder.yml), so this is the
// platform half and a backstop for the architecture. Unknown layouts are left untouched.
function pruneOnnxRuntime(nodeModules, platform, arch) {
  const napi = path.join(nodeModules, "onnxruntime-node", "bin", "napi-v6");
  const slice = path.join(napi, platform, arch);
  if (!fs.existsSync(slice)) return;
  pruneChildrenExcept(napi, new Set([platform]));
  pruneChildrenExcept(path.join(napi, platform), new Set([arch]));
}

function macProductFilename(context) {
  const productFilename = context.packager?.appInfo?.productFilename;
  if (typeof productFilename !== "string" || productFilename.trim().length === 0) {
    throw new Error("Packaged macOS app is missing electron-builder productFilename.");
  }
  return productFilename;
}

function resourcesDirectory(appOutDir, platform, productFilename) {
  return platform === "darwin"
    ? path.join(appOutDir, `${productFilename}.app`, "Contents", "Resources")
    : path.join(appOutDir, "resources");
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function verifyLegalResources(resourcesDir) {
  const legalDir = path.join(resourcesDir, "legal");
  if (!fs.existsSync(legalDir)) {
    throw new Error(`Packaged legal resources are missing: ${legalDir}`);
  }

  const actualFiles = fs
    .readdirSync(legalDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
  const unexpected = actualFiles.filter((name) => !LEGAL_FILES.has(name));
  const missing = [...LEGAL_FILES].filter((name) => !actualFiles.includes(name));
  if (unexpected.length > 0 || missing.length > 0) {
    throw new Error(
      `Packaged legal resources changed during packaging. Missing: ${missing.join(", ") || "<none>"}; unexpected: ${unexpected.join(", ") || "<none>"}.`,
    );
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(legalDir, "manifest.json"), "utf8"));
  } catch (error) {
    throw new Error(`Packaged legal manifest is invalid: ${error.message}`, { cause: error });
  }
  if (manifest.schemaVersion !== 1 || manifest.coverage !== "identified-components-only") {
    throw new Error("Packaged legal manifest has an unsupported schema or coverage value.");
  }
  if (!Array.isArray(manifest.files)) {
    throw new Error("Packaged legal manifest is missing its files list.");
  }

  const entries = new Map(manifest.files.map((entry) => [entry.file, entry]));
  for (const name of [...LEGAL_FILES].filter((entry) => entry !== "manifest.json")) {
    const entry = entries.get(name);
    if (
      !entry ||
      typeof entry.sha256 !== "string" ||
      !Number.isInteger(entry.bytes) ||
      typeof entry.source !== "string"
    ) {
      throw new Error(`Packaged legal manifest entry is incomplete: ${name}`);
    }
    const bytes = fs.readFileSync(path.join(legalDir, name));
    if (bytes.length !== entry.bytes || sha256(bytes) !== entry.sha256) {
      throw new Error(`Packaged legal bytes do not match manifest: ${name}`);
    }
  }

  return { directory: legalDir, files: actualFiles.length };
}

function auditPackagedPersonalData(archive) {
  // Fail the build if owner/dev state (e.g. .wrangler/cf.json), local absolute
  // paths or live credentials were ever swept into the packaged app.
  let asar;
  try {
    asar = require("@electron/asar");
  } catch (error) {
    throw new Error(
      "Packaged personal data guard requires @electron/asar; install prepared dependencies before packaging.",
      { cause: error },
    );
  }
  const findings = scanArchiveEntries(archive, asar);
  if (findings.length > 0) {
    const detail = findings.map((finding) => `${finding.path}: ${finding.category}`).join("\n");
    throw new Error(`Packaged personal data guard failed:\n${detail}`);
  }
  return findings.length;
}

function validatePublicMarketplaceConfig(value) {
  if (value !== null) {
    if (
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.keys(value).sort().join(",") !== "publishableKey,url" ||
      !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(value.url ?? "") ||
      !/^sb_publishable_[A-Za-z0-9_-]{16,512}$/.test(value.publishableKey ?? "")
    ) {
      throw new Error("PACKAGED_ACCOUNT_CONFIG_INVALID");
    }
  }
}

function verifyEmbeddedMarketplaceConfig(
  archive,
  { required = false, expected = null, reader } = {},
) {
  // The public pair and the marketplace/provider assets are generated outside
  // electron-builder. Reject an artifact that was assembled without them.
  let asar = reader;
  if (!asar) {
    try {
      asar = require("@electron/asar");
    } catch {
      throw new Error("PACKAGED_ACCOUNT_CONFIG_READER_UNAVAILABLE");
    }
  }
  let value;
  try {
    const name = "dist/marketplace-public.json";
    const entry = asar.statFile(archive, name, false);
    if (!Number.isSafeInteger(entry?.size) || entry.size < 1 || entry.size > 65536)
      throw new Error();
    const bytes = asar.extractFile(archive, name, false);
    if (bytes.length > 65536) throw new Error();
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new Error("PACKAGED_ACCOUNT_CONFIG_INVALID");
  }
  validatePublicMarketplaceConfig(value);
  if (required && value === null) throw new Error("PACKAGED_ACCOUNT_CONFIG_REQUIRED");
  if (
    required &&
    (!expected || value.url !== expected.url || value.publishableKey !== expected.publishableKey)
  )
    throw new Error("PACKAGED_ACCOUNT_CONFIG_PROJECT_MISMATCH");
  const assets = asar
    .listPackage(archive)
    .filter((entry) =>
      /dist[\\/]features[\\/](marketplace|providers[\\/]provider-install)[\\/]assets[\\/].+/.test(
        entry,
      ),
    );
  if (assets.length === 0) {
    throw new Error("Packaged app is missing marketplace/provider build assets.");
  }
  return { configured: value !== null, assets: assets.length };
}

function pruneNativeModules(appOutDir, platform, arch, productFilename) {
  const resourcesDir = resourcesDirectory(appOutDir, platform, productFilename);

  const nodeModules = path.join(resourcesDir, "app.asar.unpacked", "node_modules");
  if (!fs.existsSync(nodeModules)) return;

  const before = dirSizeSync(nodeModules);

  pruneClaudeAgentSdk(nodeModules, platform, arch);
  pruneNodePty(nodeModules, platform, arch);
  pruneSharpLibvips(nodeModules, platform, arch);
  pruneOnnxRuntime(nodeModules, platform, arch);

  const after = dirSizeSync(nodeModules);
  const savedMB = ((before - after) / 1024 / 1024).toFixed(1);
  console.log(`Pruned native modules: ${savedMB} MB removed (${fmtMB(before)} → ${fmtMB(after)})`);
}

function dirSizeSync(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) {
      try {
        total += fs.statSync(path.join(entry.parentPath || entry.path, entry.name)).size;
      } catch {}
    }
  }
  return total;
}

function fmtMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function verifyMacNativeHelpers(resourcesDir) {
  const helper = path.join(resourcesDir, "native-desktop-input", "amble-input");
  if (
    !fs.existsSync(helper) ||
    !fs.statSync(helper).isFile() ||
    !(fs.statSync(helper).mode & 0o111)
  ) {
    throw new Error("Packaged macOS app is missing its executable native desktop input helper.");
  }
  const virtualHelper = path.join(resourcesDir, "native-virtual-display", "amble-virtual-display");
  if (
    !fs.existsSync(virtualHelper) ||
    !fs.statSync(virtualHelper).isFile() ||
    !(fs.statSync(virtualHelper).mode & 0o111)
  ) {
    throw new Error("Packaged macOS app is missing its executable native virtual-screen helper.");
  }
  // System-audio helper. Capture silently yields no frames if this is absent,
  // so fail the build rather than ship a degraded Remote Desktop audio path.
  const audioHelper = path.join(resourcesDir, "native-desktop-audio", "amble-audio");
  if (
    !fs.existsSync(audioHelper) ||
    !fs.statSync(audioHelper).isFile() ||
    !(fs.statSync(audioHelper).mode & 0o111)
  ) {
    throw new Error("Packaged macOS app is missing its executable native desktop audio helper.");
  }
}

// The macOS payload is the vendor's nested app bundle. Signing covers the bundle
// and every Mach-O inside it, so a missing or non-executable inner helper becomes
// a partial signature or a notarization rejection. Assert the whole inventory
// here, before signing, so the failure names the file.
const MAC_COMPUTER_USE_BUNDLE = "Open Computer Use.app";
const MAC_COMPUTER_USE_LOCKED_USE = path.join(
  MAC_COMPUTER_USE_BUNDLE,
  "Contents",
  "Resources",
  "LockedUse",
);
// Smallest is OCULockAuth.bundle's plugin at ~200 KB universal / ~100 KB thin.
const MAC_COMPUTER_USE_MIN_BYTES = 64_000;
const MAC_COMPUTER_USE_DARWIN_EXECUTABLES = [
  path.join(MAC_COMPUTER_USE_BUNDLE, "Contents", "MacOS", "OpenComputerUse"),
  path.join(MAC_COMPUTER_USE_LOCKED_USE, "OCU Guardian.app", "Contents", "MacOS", "OCUGuardian"),
  path.join(MAC_COMPUTER_USE_LOCKED_USE, "OCULockAuth.bundle", "Contents", "MacOS", "OCULockAuth"),
  path.join(MAC_COMPUTER_USE_LOCKED_USE, "OCULockInstaller"),
  path.join(MAC_COMPUTER_USE_LOCKED_USE, "OCULockService"),
];
const MAC_COMPUTER_USE_DARWIN_PLISTS = [
  path.join(MAC_COMPUTER_USE_BUNDLE, "Contents", "Info.plist"),
  path.join(MAC_COMPUTER_USE_LOCKED_USE, "OCU Guardian.app", "Contents", "Info.plist"),
  path.join(MAC_COMPUTER_USE_LOCKED_USE, "OCULockAuth.bundle", "Contents", "Info.plist"),
];

function assertPackagedMacComputerUse(directory) {
  // Windows cannot represent Unix execute bits, so only a darwin build host can
  // prove this part. Presence and size are checked everywhere.
  const canCheckExecutableBit = process.platform === "darwin";
  for (const relative of MAC_COMPUTER_USE_DARWIN_PLISTS) {
    const file = path.join(directory, relative);
    if (!fs.existsSync(file) || !fs.lstatSync(file).isFile()) {
      throw new Error(`Packaged computer-use bundle is missing ${file}`);
    }
  }
  for (const relative of MAC_COMPUTER_USE_DARWIN_EXECUTABLES) {
    const file = path.join(directory, relative);
    if (!fs.existsSync(file)) {
      throw new Error(`Packaged computer-use bundle is missing its helper executable: ${file}`);
    }
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error(`Packaged computer-use helper is not a regular file: ${file}`);
    }
    if (canCheckExecutableBit && !(stat.mode & 0o111)) {
      throw new Error(`Packaged computer-use helper executable bit is unset: ${file}`);
    }
    if (stat.size < MAC_COMPUTER_USE_MIN_BYTES) {
      throw new Error(`Packaged computer-use helper looks truncated (${stat.size} bytes): ${file}`);
    }
  }
  return path.join(directory, MAC_COMPUTER_USE_DARWIN_EXECUTABLES[0]);
}

/**
 * Desktop control is a shipped capability, not an optional download, so a build
 * without the helper must fail here instead of installing an app whose switch
 * can only report a packaging fault.
 */
function verifyComputerUsePayload(resourcesDir, platform) {
  const directory = path.join(resourcesDir, "computer-use");
  const manifestPath = path.join(directory, "version.json");
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (error) {
    throw new Error(
      `Packaged app is missing the computer-use helper manifest at ${manifestPath}.`,
      { cause: error },
    );
  }
  if (manifest.platform !== platform) {
    throw new Error(
      `Packaged computer-use helper targets ${manifest.platform}, but this build is ${platform}.`,
    );
  }
  if (platform === "darwin") {
    return { version: manifest.version, binary: assertPackagedMacComputerUse(directory) };
  }
  const relative = platform === "win32" ? "open-computer-use.exe" : "open-computer-use";
  const binary = path.join(directory, relative);
  if (!fs.existsSync(binary) || !fs.statSync(binary).isFile()) {
    throw new Error(`Packaged app is missing its computer-use helper executable: ${binary}`);
  }
  const stat = fs.statSync(binary);
  // A Windows build host cannot represent POSIX executable bits, so it cannot verify them.
  if (platform !== "win32" && require("os").platform() !== "win32" && !(stat.mode & 0o111)) {
    throw new Error(`Packaged computer-use helper executable bit is unset: ${binary}`);
  }
  if (stat.size < 1_000_000) {
    throw new Error(`Packaged computer-use helper looks truncated (${stat.size} bytes): ${binary}`);
  }
  return { version: manifest.version, binary };
}

exports.default = async function afterPack(context) {
  const platform = context.electronPlatformName;
  assertProductDisplayName(context.packager?.appInfo, platform);
  const arch = ARCH_MAP[context.arch] || process.arch;
  const productFilename = platform === "darwin" ? macProductFilename(context) : undefined;

  // Check the actual native bytes before further preparation/signing. Apache
  // package metadata does not clear eSpeak compiled into the Sherpa binaries.
  const speechRoot = resourcesDirectory(context.appOutDir, platform, productFilename);
  if (isPendingSpeechTarget(`${platform}-${arch}`)) {
    // The runtime denies a target whose payload is not qualified, so none may be packaged.
    const speech = auditNativeSpeechPayload(speechRoot, require("@electron/asar"));
    if (!speech.passed || speech.nativeFiles > 0)
      throw new Error("NATIVE_SPEECH_UNQUALIFIED_PAYLOAD_PRESENT");
  } else {
    assertNativeSpeechPayload(speechRoot, require("@electron/asar"));
  }

  if (platform === "darwin") {
    configureMacDevelopmentToolsDmg(context);
    applyMacPermissionDescriptions(path.join(context.appOutDir, `${productFilename}.app`));
  }

  pruneNativeModules(context.appOutDir, platform, arch, productFilename);
  const resourcesDir = resourcesDirectory(context.appOutDir, platform, productFilename);
  if (platform === "darwin") {
    verifyMacNativeHelpers(resourcesDir);
  }
  const computerUse = verifyComputerUsePayload(resourcesDir, platform);
  console.log(`Verified bundled computer-use helper ${computerUse.version}.`);
  const legal = verifyLegalResources(resourcesDir);
  console.log(`Verified packaged legal resources: ${legal.files} files at ${legal.directory}`);

  auditPackagedPersonalData(path.join(resourcesDir, "app.asar"));
  console.log("Packaged personal data guard passed.");

  require("../../../../scripts/lib/packaged-import-check.cjs").verifyPackagedImports(
    path.join(resourcesDir, "app.asar"),
    require("@electron/asar"),
    require("typescript"),
  );
  console.log("Packaged imports all resolve.");

  const { verifyProtectedPayload } = require("./source-protection/index.cjs");
  const protectedPayload = await verifyProtectedPayload(resourcesDir);
  let completePayload;
  if (platform === "darwin") {
    const { auditMacosPayload } =
      await import("../../../../scripts/audit-foundation-macos-payload.mjs");
    completePayload = auditMacosPayload(path.join(context.appOutDir, `${productFilename}.app`), {
      architecture: arch,
    });
  } else {
    const { auditReleasePayload } = await import("../../../../scripts/audit-release-payload.mjs");
    completePayload = auditReleasePayload(context.appOutDir, {
      asarModule: require("@electron/asar"),
    });
  }
  if (!completePayload.passed) {
    throw new Error(`RELEASE_PAYLOAD_AUDIT_FAILED: ${JSON.stringify(completePayload.findings)}`);
  }
  console.log(
    `Verified ${protectedPayload.files} protected scripts and the complete release payload.`,
  );

  const requireAccountConfig = process.env.LYRE_REQUIRE_ACCOUNT_CONFIG === "1";
  const expectedAccountConfig = requireAccountConfig ? publicMarketplaceConfig(process.env) : null;
  if (requireAccountConfig && expectedAccountConfig === null)
    throw new Error("PACKAGED_ACCOUNT_CONFIG_EXPECTED_PROJECT_MISSING");
  const embedded = verifyEmbeddedMarketplaceConfig(path.join(resourcesDir, "app.asar"), {
    required: requireAccountConfig,
    expected: expectedAccountConfig,
  });
  console.log(
    `Verified embedded marketplace config (${embedded.configured ? "configured" : "pinned catalog"}) and ${embedded.assets} assets.`,
  );

  if (platform === "linux") {
    installLinuxLauncher(context.appOutDir);
    routeLinuxFusesToBinary(context.packager);
  }

  if (platform === "linux" || platform === "win32") {
    if (arch !== process.arch) {
      console.log(
        `Skipping packaged-app smoke: build arch ${arch} differs from host ${process.arch}.`,
      );
    } else {
      await smokeUnpackedAppIfRequested(context.appOutDir, platform);
    }
  }
  if (platform === "win32") {
    const executable = path.join(
      context.appOutDir,
      `${context.packager.appInfo.productFilename}.exe`,
    );
    const ready = await waitForWindowsExecutableRelease(executable);
    console.log(
      `Windows packaged executable released: ${ready.attempts} probes, ${ready.waitedMs}ms.`,
    );
    routeWindowsExecutableWrites({ packager: context.packager, executable });
  }
};

exports.pruneNativeModules = pruneNativeModules;
exports.pruneOnnxRuntime = pruneOnnxRuntime;
exports.verifyComputerUsePayload = verifyComputerUsePayload;
exports.verifyEmbeddedMarketplaceConfig = verifyEmbeddedMarketplaceConfig;

async function smokeUnpackedAppIfRequested(appOutDir, platform) {
  if (process.env.PASEO_DESKTOP_SMOKE !== "1") {
    return;
  }

  await smokePackagedDesktopApp({
    appPath: appOutDir,
    ...(platform === "linux" && process.env.PASEO_DESKTOP_SMOKE_EXPECT_SANDBOX === "enabled"
      ? { expectedSandbox: true }
      : {}),
  });
  // The release producer requires this marker: the packaged image feature must run in the
  // built app, not only be present in it. The probe exists for win32 and linux only.
  if (platform === "win32" || platform === "linux") {
    const images = smokePackagedImages({ appPath: appOutDir, platform, arch: process.arch });
    console.log(images.marker);
  }
}
