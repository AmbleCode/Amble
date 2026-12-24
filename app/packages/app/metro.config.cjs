// Modified by Amble Contributors. See app/MODIFICATIONS.md.
const { getDefaultConfig } = require("expo/metro-config");
const { resolve } = require("metro-resolver");
const path = require("path");
const { resolveVSCodeRouterOverlay } = require("../../scripts/vscode-studio-metro.cjs");

// Windows dev: Metro's cache/asset reads use fs.promises.readFile, which graceful-fs does
// not patch. A 10k-module graph opens thousands of handles at once and hits EMFILE.
// Cap concurrent reads and retry on EMFILE/ENFILE.
(function limitPromiseReads() {
  const fsPromises = require("fs").promises;
  if (fsPromises.readFile.__ambleLimited) return;
  const originalReadFile = fsPromises.readFile.bind(fsPromises);
  const maxConcurrent = 64;
  let active = 0;
  const waiting = [];
  const release = () => {
    active -= 1;
    const next = waiting.shift();
    if (next) next();
  };
  const acquire = () =>
    active < maxConcurrent
      ? ((active += 1), Promise.resolve())
      : new Promise((done) =>
          waiting.push(() => {
            active += 1;
            done();
          }),
        );
  const limited = async (...args) => {
    await acquire();
    try {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await originalReadFile(...args);
        } catch (error) {
          const retryable = error && (error.code === "EMFILE" || error.code === "ENFILE");
          if (!retryable || attempt >= 8) throw error;
          await new Promise((done) => setTimeout(done, 25 * 2 ** attempt));
        }
      }
    } finally {
      release();
    }
  };
  limited.__ambleLimited = true;
  fsPromises.readFile = limited;
})();

const projectRoot = __dirname;
const appNodeModulesRoot = path.resolve(projectRoot, "node_modules");
const appSrcRoot = path.resolve(projectRoot, "src");
const isWatchdogBuild = process.env.AMBLE_WATCHDOG_BUILD === "1";
const isFdroidBuild = process.env.AMBLE_FDROID_BUILD === "1";
const isWebProfilingBuild = process.env.AMBLE_WEB_PROFILING === "1";
const fdroidModuleOverrides = {
  "expo-camera": path.resolve(appSrcRoot, "fdroid/expo-camera.tsx"),
  "expo-notifications": path.resolve(appSrcRoot, "fdroid/expo-notifications.ts"),
};
const customWebPlatform = (process.env.AMBLE_WEB_PLATFORM ?? "")
  .trim()
  .replace(/^\./, "")
  .toLowerCase();

const config = getDefaultConfig(projectRoot);
// The native Legal screen bundles its licence texts with `require("...txt")`; Metro only treats a
// file type as an asset when it is listed here.
if (!config.resolver.assetExts.includes("txt")) {
  config.resolver.assetExts = [...config.resolver.assetExts, "txt"];
}
if (!config.resolver.assetExts.includes("woff2")) {
  config.resolver.assetExts.push("woff2");
}
// The suffix invalidates transform caches written before inline requires.
config.cacheVersion = `${isWatchdogBuild ? "watchdog" : "standard"}-inline-requires`;

if (isWebProfilingBuild) {
  config.transformer.minifierConfig = {
    ...config.transformer.minifierConfig,
    keep_classnames: true,
    keep_fnames: true,
    mangle: {
      ...(typeof config.transformer.minifierConfig?.mangle === "object"
        ? config.transformer.minifierConfig.mangle
        : {}),
      keep_classnames: true,
      keep_fnames: true,
    },
  };
}

// Inline requires: a named, default or namespace import becomes a `require` at each use, so a
// module evaluates when the code that uses it first runs, not when the bundle loads. Cold start
// then evaluates what the first screen renders instead of the whole app. A bare `import "x"`
// stays eager and in source order; `index.ts` lists the startup side effects that way. A
// module whose only purpose is an import-time side effect stops running once nothing
// references it: start that work explicitly from `index.ts`.
const getDefaultTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (...args) => {
  const options = await getDefaultTransformOptions(...args);
  return {
    ...options,
    transform: { ...options.transform, inlineRequires: true },
  };
};
const defaultResolveRequest = config.resolver.resolveRequest ?? resolve;

// Keep app exports deterministic across dev machines and CI. Metro's Watchman
// crawler behavior depends on the host Watchman build/capabilities, while the
// node crawler is the path used when Watchman is absent.
config.resolver.useWatchman = false;

const escapedAppSrcRoot = appSrcRoot
  .split(path.sep)
  .map((segment) => segment.replace(/[|\\{}()[\]^$+*?.]/g, "\\$&"))
  .join("[\\\\/]");
const pathSeparatorPattern = "[\\\\/]";

config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  react: path.join(appNodeModulesRoot, "react"),
  "react-dom": path.join(appNodeModulesRoot, "react-dom"),
  "react/jsx-runtime": path.join(appNodeModulesRoot, "react/jsx-runtime"),
  "react/jsx-dev-runtime": path.join(appNodeModulesRoot, "react/jsx-dev-runtime"),
};
config.resolver.blockList = new RegExp(
  `(^${escapedAppSrcRoot}${pathSeparatorPattern}.*\\.(test|spec)\\.(ts|tsx)$|${pathSeparatorPattern}__tests__${pathSeparatorPattern}.*)$`,
);

function isLocalModuleImport(moduleName) {
  return (
    moduleName.startsWith("./") ||
    moduleName.startsWith("../") ||
    moduleName.startsWith("@/") ||
    path.isAbsolute(moduleName)
  );
}

function resolveWithExtensionFallback(context, moduleName, platform) {
  try {
    return defaultResolveRequest(context, moduleName, platform);
  } catch (error) {
    if (/\.[mc]?js$/.test(moduleName)) {
      try {
        return defaultResolveRequest(context, moduleName.replace(/\.[mc]?js$/, ""), platform);
      } catch {
        // Fall back to original error
      }
    }
    throw error;
  }
}

function resolveWithCustomWebOverlay(context, moduleName, platform) {
  const shouldResolveCustomWebVariant =
    platform === "web" &&
    customWebPlatform.length > 0 &&
    customWebPlatform !== "web" &&
    isLocalModuleImport(moduleName);

  if (shouldResolveCustomWebVariant) {
    const overlayContext = {
      ...context,
      // Resolve only "<custom-platform>.<ext>" variants in overlay mode.
      sourceExts: context.sourceExts.map((ext) => `${customWebPlatform}.${ext}`),
      preferNativePlatform: false,
    };

    try {
      return resolveWithExtensionFallback(overlayContext, moduleName, null);
    } catch {
      // Ignore overlay misses and continue with normal web resolution.
    }
  }

  return resolveWithExtensionFallback(context, moduleName, platform);
}

const expoSetupSuffix = `${path.sep}expo${path.sep}src${path.sep}async-require${path.sep}setup.ts`;

// Manual browser refresh. The preview launcher sets AMBLE_PREVIEW_MANUAL_REFRESH so a Metro
// rebuild (another agent saving a file) does not hot-swap modules or reload the page under
// the person using it. The adapter keeps Expo's sockets and logging but disables the HMR
// client; updates apply when the page is reloaded. The match is on Expo's own setup module,
// so the adapter requiring the real setupHMR cannot recurse.
function isManualRefreshSetupRequest(origin, moduleName, platform) {
  return (
    platform === "web" &&
    process.env.AMBLE_PREVIEW_MANUAL_REFRESH === "1" &&
    moduleName === "./setupHMR" &&
    Boolean(origin) &&
    origin.endsWith(expoSetupSuffix)
  );
}

// The profiling renderer a watchdog or web profiling build resolves in place of the production one.
function profilingModuleName(origin, moduleName, platform) {
  if (
    isWatchdogBuild &&
    platform === "android" &&
    /[/\\]Renderer[/\\]shims[/\\]/.test(origin) &&
    /implementations\/(ReactFabric|ReactNativeRenderer)-prod$/.test(moduleName)
  ) {
    return moduleName.replace(/-prod$/, "-profiling");
  }
  if (isWebProfilingBuild && platform === "web" && moduleName === "react-dom/client") {
    return "react-dom/profiling";
  }
  return null;
}

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (
    platform === "web" &&
    customWebPlatform === "vscode" &&
    moduleName === "@react-native-async-storage/async-storage" &&
    context.originModulePath !==
      path.join(
        appSrcRoot,
        "features/app-development/vscode-studio/composition/async-storage.vscode.ts",
      )
  ) {
    return {
      type: "sourceFile",
      filePath: path.join(
        appSrcRoot,
        "features/app-development/vscode-studio/composition/async-storage.vscode.ts",
      ),
    };
  }
  const profilingName = profilingModuleName(context.originModulePath, moduleName, platform);
  if (profilingName) {
    return defaultResolveRequest(context, profilingName, platform);
  }
  if (isFdroidBuild && platform === "android" && fdroidModuleOverrides[moduleName]) {
    return resolveWithCustomWebOverlay(context, fdroidModuleOverrides[moduleName], platform);
  }

  // Nearby pairing runs SRP in the app; tssrp6a's platform hook gets Expo's native digest.
  const origin = context.originModulePath;
  if (
    platform !== "web" &&
    origin &&
    origin.includes(`${path.sep}tssrp6a${path.sep}dist${path.sep}`) &&
    (moduleName === "./crossEnvCrypto" || moduleName === "./crossEnvCrypto.js")
  ) {
    return {
      type: "sourceFile",
      filePath: path.join(appSrcRoot, "polyfills/srp-crypto.native.ts"),
    };
  }

  if (isManualRefreshSetupRequest(origin, moduleName, platform)) {
    return {
      type: "sourceFile",
      filePath: path.join(projectRoot, "scripts/preview-manual-refresh.cjs"),
    };
  }

  const resolved = resolveWithCustomWebOverlay(context, moduleName, platform);
  return resolveVSCodeRouterOverlay(context, resolved, platform, customWebPlatform, appSrcRoot);
};

if (process.env.AMBLE_SERVE_SIM_PREVIEW === "1") {
  const { simMiddleware } = require("serve-sim/middleware");
  const originalEnhanceMiddleware = config.server?.enhanceMiddleware;
  config.server = config.server ?? {};
  config.server.enhanceMiddleware = (metroMiddleware, server) => {
    const middleware = originalEnhanceMiddleware
      ? originalEnhanceMiddleware(metroMiddleware, server)
      : metroMiddleware;
    const serveSimulator = simMiddleware({
      basePath: "/.sim",
      device: process.env.AMBLE_SERVE_SIM_DEVICE_UDID,
    });
    return (req, res, next) => {
      serveSimulator(req, res, (error) => {
        if (error) {
          if (next) {
            next(error);
            return;
          }
          throw error;
        }
        middleware(req, res, next);
      });
    };
  };
}

// Preview-test sample session. Only the test launcher sets the secret file. A page served
// from another origin (a remote viewer reaching this dev server through the host's service
// proxy) cannot open the loopback test host itself, so Metro carries the bounded sample
// socket over HTTP on the page's own origin. The server half is
// packages/server/src/features/mobile-viewer/preview-test-session; the secret never reaches the browser.
const previewTestBridgeSecretFile = process.env.AMBLE_PREVIEW_TEST_BRIDGE_SECRET_FILE;
if (previewTestBridgeSecretFile) {
  const { createPreviewTestHttpBridge, HTTP_PATH } = require("./scripts/preview-test-http.cjs");
  const previousEnhanceMiddleware = config.server?.enhanceMiddleware;
  config.server = config.server ?? {};
  config.server.enhanceMiddleware = (metroMiddleware, server) => {
    const nextMiddleware = previousEnhanceMiddleware
      ? previousEnhanceMiddleware(metroMiddleware, server)
      : metroMiddleware;
    let fixtureHttp;
    return (req, res, next) => {
      if (req.url !== HTTP_PATH) return nextMiddleware(req, res, next);
      if (!fixtureHttp) {
        fixtureHttp = createPreviewTestHttpBridge({
          secretFile: previewTestBridgeSecretFile,
          port: process.env.AMBLE_PREVIEW_TEST_BRIDGE_PORT,
        });
        req.socket.server?.once("close", () => fixtureHttp.close());
      }
      return fixtureHttp.handle(req, res, () => nextMiddleware(req, res, next));
    };
  };
}

if (process.env.AMBLE_BROWSER_INVENTORY_REQUEST) {
  const { observeMetroExport } = require("../../scripts/metro-export-inventory.cjs");
  config.serializer.customSerializer = observeMetroExport(
    config.serializer?.customSerializer,
    process.env.AMBLE_BROWSER_INVENTORY_REQUEST,
  );
}

module.exports = config;
