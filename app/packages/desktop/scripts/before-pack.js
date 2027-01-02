const { execFileSync } = require("node:child_process");
const { existsSync, readFileSync, readdirSync, statSync } = require("node:fs");
const path = require("node:path");
const {
  resolveDist,
  verifyImageDecoderRuntime,
  verifyNativePreviewAssets,
} = require("./check-server-dist-integrity.cjs");

const desktop = path.resolve(__dirname, "..");
const PUBLIC_CONFIG = path.join(desktop, "dist", "marketplace-public.json");
const { buildNativeDesktopAudio } = require("./build-native-desktop-audio.cjs");
const { buildNativeDesktopInput } = require("./build-native-desktop-input.cjs");
const { buildNativeVirtualDisplay } = require("./build-native-virtual-display.cjs");
const { buildNativeScreenGuard } = require("./build-native-screen-guard.cjs");
const { buildLinuxPortal } = require("./build-linux-portal.cjs");
const { buildWindowsVdd } = require("./build-windows-vdd.cjs");
const { buildWindowsElevatedInput } = require("./build-windows-elevated-input.cjs");
const { buildMacDevelopmentTools } = require("./development-tools/index.cjs");
const { stageComputerUse } = require("./stage-computer-use.cjs");
const { vendorBaguette } = require("./vendor-baguette.cjs");
const { vendorServeSim } = require("./vendor-serve-sim.cjs");
const {
  verifyPreparedSpeechTarget,
} = require("../../server/src/server/speech/providers/local/sherpa/native-runtime/check-package.cjs");
const ASSET_DIRECTORIES = [
  path.join(desktop, "dist", "features", "providers", "provider-install", "assets"),
];

function run(script, args) {
  execFileSync(process.execPath, [path.join(__dirname, script), ...args], {
    cwd: desktop,
    stdio: "inherit",
    env: process.env,
  });
}

function verifyGeneratedConfig() {
  // Absence, not just an invalid payload, is the direct-build failure mode this
  // guard blocks: the public pair and the pinned `null` both count as generated.
  if (!existsSync(PUBLIC_CONFIG) || !statSync(PUBLIC_CONFIG).isFile()) {
    throw new Error(
      "Marketplace public configuration was not generated before packaging; run build:main or the root config step.",
    );
  }
  let value;
  try {
    value = JSON.parse(readFileSync(PUBLIC_CONFIG, "utf8"));
  } catch (error) {
    throw new Error("Marketplace public configuration is not valid JSON.", { cause: error });
  }
  const isNull = value === null;
  const isValid =
    !isNull &&
    typeof value === "object" &&
    Object.keys(value).sort().join(",") === "publishableKey,url" &&
    typeof value.url === "string" &&
    typeof value.publishableKey === "string";
  if (!isNull && !isValid) {
    throw new Error("Marketplace public configuration has an unexpected shape.");
  }
}

function verifyGeneratedAssets() {
  for (const directory of ASSET_DIRECTORIES) {
    if (!existsSync(directory) || !readdirSync(directory).length) {
      throw new Error(`Marketplace build assets were not generated: ${directory}`);
    }
  }
}

// Regenerate the public configuration and marketplace/provider assets from the
// repository `.env` immediately before packaging, so invoking electron-builder
// directly cannot ship a build that silently skipped the npm build:main step.
exports.default = async function beforePack(context) {
  // No add-on ships inside the installer (owner decision 2026-12-02), so none is built here.
  verifyImageDecoderRuntime();
  verifyNativePreviewAssets(resolveDist([]));
  const arch = { 0: "ia32", 1: "x64", 2: "arm", 3: "arm64", 4: "universal" }[context.arch];
  if (!arch) throw new Error("Unsupported target architecture.");
  verifyPreparedSpeechTarget(resolveDist([]), context.electronPlatformName, arch);
  if (context.electronPlatformName === "darwin") {
    buildMacDevelopmentTools(arch);
    // The Mac App Store edition never carries it: baguette uses private frameworks.
    if (context.electronPlatformName === "darwin") await vendorBaguette(arch);
    if (context.electronPlatformName === "darwin") await vendorServeSim(arch);
    buildNativeDesktopInput(arch, path.join(desktop, "dist", "native-desktop-input"));
    buildNativeDesktopAudio(arch, path.join(desktop, "dist", "native-desktop-audio"));
    buildNativeVirtualDisplay(arch, path.join(desktop, "dist", "native-virtual-display"));
    buildNativeScreenGuard(arch, path.join(desktop, "dist", "native-screen-guard"));
  }
  if (context.electronPlatformName === "linux") buildLinuxPortal(arch);
  if (context.electronPlatformName === "win32") {
    buildWindowsVdd(arch, path.join(desktop, "dist", `native-vdd-${arch}`));
    buildWindowsElevatedInput(arch, path.join(desktop, "dist", `native-elevated-input-${arch}`));
  }
  // Desktop control needs a helper present at install time, so stage the pinned
  // copy for this target before packaging. A failure here stops the build rather
  // than shipping a feature that reports "helper missing".
  await stageComputerUse({
    platform: context.electronPlatformName,
    arch,
    outDir: path.join(desktop, "dist", "computer-use"),
  });
  run("copy-build-assets.cjs", []);
  run("build-account-public-config.cjs", ["--from-root-env"]);
  verifyGeneratedConfig();
  verifyGeneratedAssets();
  console.log("Marketplace public configuration and assets regenerated before packaging.");
  const {
    prepareProtectedSources,
    configureProtectedSources,
    buildStage,
    configureSourceMapCleanup,
  } = require("./source-protection/index.cjs");
  const { createSourceInclusion } = require("./source-protection/file-filters.cjs");
  const prepared = await prepareProtectedSources({
    desktop,
    include: createSourceInclusion(context),
    ...(await buildStage(context, desktop)),
  });
  configureProtectedSources(context.packager.config, prepared);
  await configureSourceMapCleanup(context, prepared);
  console.log(
    `Prepared ${prepared.manifest.entries.length} protected release scripts. Private maps: ${prepared.stage}`,
  );
};
