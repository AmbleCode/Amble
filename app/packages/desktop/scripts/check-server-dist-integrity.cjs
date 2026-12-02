// Guards packaging against a drifted image decoder.
//
// before-pack.js calls this so every electron-builder invocation fails loudly instead
// of packaging a daemon whose image decoder cannot run.
//
// It verifies the installed sharp decoder. The host image worker
// refuses any version other than the server's exact pin (DECODER_VERSION_UNAVAILABLE),
// so a drifted node_modules tree otherwise packages a daemon that fails every image
// send with IMAGE_ATTACHMENT_CHECKER_FAILED.
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");

const desktop = path.resolve(__dirname, "..");

function resolveDist(argv) {
  const index = argv.indexOf("--dist");
  if (index !== -1 && argv[index + 1]) return path.resolve(argv[index + 1]);
  // The packaged app resolves @getpaseo/server through the workspace symlink, so the
  // workspace dist is the exact input electron-builder copies.
  return path.resolve(desktop, "..", "server", "dist");
}

function verifyImageDecoderRuntime(options = {}) {
  const serverManifestPath =
    options.serverPackagePath ?? path.resolve(desktop, "..", "server", "package.json");
  const pinned = JSON.parse(readFileSync(serverManifestPath, "utf8")).dependencies?.sharp;
  if (typeof pinned !== "string" || !/^\d+\.\d+\.\d+$/.test(pinned)) {
    throw new Error(
      `@getpaseo/server must pin sharp to an exact qualified version; found ${JSON.stringify(pinned)}.`,
    );
  }
  let sharpManifestPath = options.sharpPackagePath;
  if (!sharpManifestPath) {
    try {
      const entry = require.resolve("sharp", {
        paths: [path.dirname(serverManifestPath)],
      });
      // Sharp's public exports do not expose package.json. Resolve the entry
      // without loading native code, then inspect its owning package.
      let directory = path.dirname(entry);
      while (!existsSync(path.join(directory, "package.json"))) {
        const parent = path.dirname(directory);
        if (parent === directory) throw new Error("Sharp package manifest missing.");
        directory = parent;
      }
      sharpManifestPath = path.join(directory, "package.json");
    } catch (error) {
      throw new Error(
        `Cannot resolve the sharp decoder from ${path.dirname(serverManifestPath)}. ` +
          "Install workspace dependencies before packaging.",
        { cause: error },
      );
    }
  }
  const manifest = JSON.parse(readFileSync(sharpManifestPath, "utf8"));
  if (manifest.name !== "sharp") throw new Error("Resolved decoder package is not sharp.");
  const installed = manifest.version;
  if (installed !== pinned) {
    throw new Error(
      `Installed sharp ${installed} at ${sharpManifestPath} does not match the qualified pin ${pinned}. ` +
        "The host image worker rejects other versions, so every image send would fail with " +
        "IMAGE_ATTACHMENT_CHECKER_FAILED. Restore the lockfile install (npm ci) in app/ " +
        "before packaging.",
    );
  }
}

const XCTEST_ASSETS = "server/features/app-development/native-app-preview/native/xctest-preview";

// The iOS preview builds its input helper from these sources on the user's Mac. The
// server's copy-native-assets step puts them in dist; a package without them cannot
// complete any iOS preview.
function verifyNativePreviewAssets(dist) {
  const root = path.join(dist, ...XCTEST_ASSETS.split("/"));
  let files;
  try {
    files = JSON.parse(readFileSync(path.join(root, "xctest-preview.manifest.json"), "utf8")).files;
  } catch (error) {
    throw new Error(
      `iOS preview sources are missing from ${root}. Rebuild the server (npm run build:server) ` +
        "before packaging.",
      { cause: error },
    );
  }
  const missing = (Array.isArray(files) ? files : []).filter(
    (file) => !existsSync(path.join(root, ...String(file.path).split("/"))),
  );
  if (!Array.isArray(files) || files.length === 0 || missing.length > 0) {
    throw new Error(`iOS preview sources are incomplete in ${root}. Rebuild the server.`);
  }
}

function main(argv) {
  verifyImageDecoderRuntime();
  console.log("Verified qualified sharp image decoder in the workspace install.");
  verifyNativePreviewAssets(resolveDist(argv));
  console.log("Verified iOS preview helper sources in the server build.");
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

module.exports = { resolveDist, verifyImageDecoderRuntime, verifyNativePreviewAssets };
