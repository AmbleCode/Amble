// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { spawn } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { constants as zlibConstants, createBrotliCompress, createGzip } from "node:zlib";
import {
  recordWebUiBuild,
  webUiSourceDigest,
  webUiCompiledDigest,
  webUiExportEnvironment,
  assertWebUiInputsUnchanged,
  recordWebUiMetroInputs,
  webUiToolchainFiles,
  webUiPublicCopies,
} from "./daemon-web-ui-assets.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const APP_DIR = path.join(REPO_ROOT, "packages", "app");
const SOURCE_DIST = path.join(APP_DIR, "dist");
const TARGET_DIST = path.join(REPO_ROOT, "packages", "server", "dist", "server", "web-ui");
const COMPRESS_EXTENSIONS = new Set([".html", ".js", ".css", ".json", ".svg", ".map"]);
const require = createRequire(import.meta.url);
const { createInventoryRequest, finishInventory } = require("./metro-export-inventory.cjs");

function fmtMiB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
}

function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      shell: false,
      ...options,
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Command failed with exit code ${code}: ${command} ${args.join(" ")}`));
        return;
      }
      resolve();
    });
  });
}

async function prepareBrowserDependencies(environment) {
  console.log("Preparing browser dependencies...");
  const npmCli = [
    process.env.npm_execpath,
    path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js"),
    path.resolve(path.dirname(process.execPath), "../lib/node_modules/npm/bin/npm-cli.js"),
  ].find((candidate) => candidate?.endsWith(".js") && existsSync(candidate));
  if (!npmCli) {
    throw new Error("npm-cli.js could not be found for the selected Node installation");
  }
  await run(process.execPath, [npmCli, "run", "build:app-deps"], {
    cwd: REPO_ROOT,
    env: environment,
  });
}

async function cleanTarget() {
  console.log(`Cleaning ${path.relative(REPO_ROOT, TARGET_DIST)}...`);
  await rm(TARGET_DIST, { recursive: true, force: true });
  await mkdir(TARGET_DIST, { recursive: true });
}

async function copyAssets(files) {
  console.log(`Copying assets to ${path.relative(REPO_ROOT, TARGET_DIST)}...`);
  for (const file of files) {
    const target = path.join(TARGET_DIST, file.path);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(SOURCE_DIST, file.path), target);
  }
}

async function compressFile(filePath) {
  const brotliPath = `${filePath}.br`;
  const gzipPath = `${filePath}.gz`;
  await Promise.all([
    pipeline(
      createReadStream(filePath),
      createBrotliCompress({
        params: {
          [zlibConstants.BROTLI_PARAM_QUALITY]: zlibConstants.BROTLI_MAX_QUALITY,
        },
      }),
      createWriteStream(brotliPath),
    ),
    pipeline(createReadStream(filePath), createGzip(), createWriteStream(gzipPath)),
  ]);
}

async function precompressAssets(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile());
  const dirs = entries.filter((entry) => entry.isDirectory());

  for (const file of files) {
    const filePath = path.join(dir, file.name);
    if (COMPRESS_EXTENSIONS.has(path.extname(file.name).toLowerCase())) {
      await compressFile(filePath);
    }
  }

  for (const subdir of dirs) {
    await precompressAssets(path.join(dir, subdir.name));
  }
}

async function measureBundle(dir) {
  let raw = 0;
  let gzip = 0;
  let brotli = 0;

  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(entryPath);
        continue;
      }
      const info = await stat(entryPath);
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === ".br") {
        brotli += info.size;
      } else if (ext === ".gz") {
        gzip += info.size;
      } else {
        raw += info.size;
      }
    }
  }

  await walk(dir);
  return { raw, gzip, brotli };
}

async function main() {
  if (process.env.PASEO_WEB_PLATFORM && process.env.PASEO_WEB_PLATFORM !== "web") {
    throw new Error("Daemon packaging requires the normal browser web client");
  }
  const environment = webUiExportEnvironment();
  await prepareBrowserDependencies(environment);
  const sourceDigest = webUiSourceDigest(REPO_ROOT);
  const compiledDigest = webUiCompiledDigest(REPO_ROOT);
  const binding = createInventoryRequest({
    directory: path.resolve(REPO_ROOT, "../output/daemon-web-ui", `metro-${Date.now()}`),
    outputDirectory: SOURCE_DIST,
    foundationDirectory: REPO_ROOT,
    requiredFiles: [],
    reviewFiles: [
      fileURLToPath(import.meta.url),
      path.join(__dirname, "daemon-web-ui-assets.mjs"),
      path.join(APP_DIR, "metro.config.cjs"),
      ...webUiToolchainFiles(REPO_ROOT),
    ],
    copiedFiles: webUiPublicCopies(path.join(APP_DIR, "public")),
    generatedFiles: [
      {
        output: "index.html",
        kind: "expo-single-html",
        sources: [path.join(APP_DIR, "public/index.html"), path.join(APP_DIR, "app.config.js")],
      },
      {
        output: "metadata.json",
        kind: "expo-web-metadata",
        sources: [path.join(APP_DIR, "package.json")],
      },
      {
        output: "favicon.ico",
        kind: "expo-favicon",
        sources: [
          path.join(APP_DIR, "assets/images/favicon.png"),
          path.join(APP_DIR, "app.config.js"),
        ],
      },
    ],
  });
  console.log("Exporting normal browser web app...");
  await run(
    process.execPath,
    [
      require.resolve("expo/bin/cli"),
      "export",
      "--platform",
      "web",
      "--clear",
      "--max-workers",
      "1",
    ],
    {
      cwd: APP_DIR,
      env: {
        ...environment,
        // The export environment is an allowlist, so the job-level NODE_OPTIONS
        // never reached Metro. The browser bundle needs more than the default heap.
        NODE_OPTIONS:
          /--max-old-space-size=\d+/.exec(process.env.NODE_OPTIONS ?? "")?.[0] ??
          "--max-old-space-size=6144",
        AMBLE_BROWSER_INVENTORY_REQUEST: binding.requestFile,
      },
    },
  );

  const sourceStat = await stat(SOURCE_DIST).catch(() => null);
  if (!sourceStat?.isDirectory()) {
    throw new Error(`Browser web export not found at ${SOURCE_DIST}`);
  }

  const qualifiedExport = finishInventory(binding);
  await cleanTarget();
  await copyAssets(qualifiedExport.files);
  for (const file of qualifiedExport.files) {
    if (
      createHash("sha256")
        .update(readFileSync(path.join(TARGET_DIST, file.path)))
        .digest("hex") !== file.sha256
    )
      throw new Error("WEB_UI_COPY_CHANGED");
  }
  await precompressAssets(TARGET_DIST);

  assertWebUiInputsUnchanged(REPO_ROOT, sourceDigest, compiledDigest);
  const inputBindingSha256 = recordWebUiMetroInputs(REPO_ROOT, binding);
  recordWebUiBuild(
    path.dirname(TARGET_DIST),
    sourceDigest,
    compiledDigest,
    inputBindingSha256,
    qualifiedExport.files,
  );

  const sizes = await measureBundle(TARGET_DIST);
  console.log("Daemon web UI bundle:");
  console.log(`  raw:    ${fmtMiB(sizes.raw)}`);
  console.log(`  gzip:   ${fmtMiB(sizes.gzip)}`);
  console.log(`  brotli: ${fmtMiB(sizes.brotli)}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
