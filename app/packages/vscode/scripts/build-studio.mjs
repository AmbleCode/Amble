import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  cpSync,
  renameSync,
  lstatSync,
  appendFileSync,
  rmSync,
} from "node:fs";
import { join, resolve, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { readRuntimeLicense } from "./runtime-license.mjs";
import { studioExportEvidence } from "./build-evidence.mjs";
import {
  readStudioExport,
  createStudioInventory,
  verifyStudioInventory,
  sha256,
} from "./studio-assets.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repository = resolve(root, "../../..");
const app = join(repository, "app");
const requireFoundation = createRequire(join(app, "package.json"));
const { createInventoryRequest } = requireFoundation("./scripts/metro-export-inventory.cjs");
export const studioSourcePaths = [
  "packages/app/src",
  "packages/app/assets",
  "packages/app/public",
  "packages/client/src",
  "packages/client/dist",
  "packages/document-readers/src",
  "packages/document-readers/dist",
  "packages/protocol/src",
  "packages/protocol/dist",
  "packages/relay/src",
  "packages/relay/dist",
  "packages/highlight/src",
  "packages/highlight/dist",
  "packages/plugin/src",
  "packages/plugin/dist",
  "packages/vscode/src/studio",
  "packages/vscode/src/studio-connection/browser.ts",
  "packages/vscode/src/studio-connection/wire.ts",
  "packages/vscode/src/studio-persistence/browser.ts",
];
export const studioConfigPaths = [
  "package-lock.json",
  "MODIFICATIONS.md",
  "packages/app/package.json",
  "packages/document-readers/package.json",
  "packages/app/index.ts",
  "packages/app/app.config.js",
  "packages/app/metro.config.cjs",
  "scripts/vscode-studio-metro.cjs",
  "scripts/metro-export-inventory.cjs",
  "packages/app/amble-version.json",
  "packages/vscode/scripts/build-studio.mjs",
  "packages/vscode/scripts/build-evidence.mjs",
  "packages/vscode/scripts/studio-assets.mjs",
  "packages/vscode/scripts/runtime-license.mjs",
];

/** Bind runtime sources/configuration and the compiled libraries Expo actually imports. */
export function studioSourceDigest({
  foundationDirectory = app,
  repositoryDirectory = repository,
  extensionDirectory = root,
  resolveDependency = (name) => requireFoundation.resolve(name),
  publicConfiguration = publicAccountConfiguration(),
} = {}) {
  const entries = [];
  const visit = (path) => {
    if (!existsSync(path)) throw new Error("AMBLE_STUDIO_BUILD_INPUT_MISSING");
    if (lstatSync(path).isSymbolicLink()) throw new Error("AMBLE_STUDIO_BUILD_INPUT_LINK");
    if (lstatSync(path).isDirectory()) {
      for (const entry of readdirSync(path).sort()) {
        if (
          entry === "__tests__" ||
          /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry) ||
          /\.(?:md|mdx)$/.test(entry)
        )
          continue;
        visit(join(path, entry));
      }
    } else
      entries.push([
        relative(foundationDirectory, path).replaceAll("\\", "/"),
        sha256(readFileSync(path)),
      ]);
  };
  for (const prefix of studioSourcePaths) visit(join(foundationDirectory, prefix));
  for (const path of studioConfigPaths) visit(join(foundationDirectory, path));
  visit(join(repositoryDirectory, "legal/licenses/paseo.txt"));
  visit(join(extensionDirectory, "scripts/runtime-licenses"));
  for (const name of [
    "expo-router/build/fork/useLinking.native.js",
    "expo-router/build/getLinkingConfig.js",
    "@react-native-async-storage/async-storage/lib/module/AsyncStorage.js",
  ])
    visit(resolveDependency(name));
  // Metro's asset and image decoders are build inputs. A changed decoder must not reuse a
  // browser export from different tooling. Metro 0.84 carries its own decoder (src/lib/imageSize),
  // so no separate image-size package or patch is bound.
  const metroRoot = dirname(resolveDependency("metro/package.json"));
  visit(join(metroRoot, "src/Assets.js"));
  visit(join(metroRoot, "src/lib/imageSize.js"));
  entries.push([
    "reviewed-public-account-configuration",
    sha256(JSON.stringify(publicConfiguration)),
  ]);
  return sha256(JSON.stringify(entries));
}

function publicAccountConfiguration() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url && !key) return null;
  if (
    !url ||
    !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) ||
    !key ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) ||
    key.length > 8192
  )
    throw new Error("AMBLE_STUDIO_PUBLIC_ACCOUNT_CONFIG_INVALID");
  return { url, key };
}

export function readCachedBundle(inventoryPath, digest, extensionDirectory = root) {
  if (existsSync(inventoryPath)) {
    let previous;
    try {
      previous = JSON.parse(readFileSync(inventoryPath, "utf8"));
    } catch {
      /* A truncated mutable build cache is rebuilt; frozen artifacts are untouched. */
    }
    if (previous?.sourceDigest === digest) {
      try {
        verifyStudioInventory(previous, (name) =>
          readFileSync(join(extensionDirectory, "dist/studio", name)),
        );
        return previous;
      } catch {
        /* Changed/missing cache bytes cannot reuse acceptance; export fresh inputs. */
      }
    }
  }
}

function addRuntimeNotices(files, binding) {
  const observations = readdirSync(binding.request.directory)
    .filter((name) => /^observation-.*\.json$/.test(name))
    .map((name) => JSON.parse(readFileSync(join(binding.request.directory, name), "utf8")));
  if (
    !observations.length ||
    observations.some(
      (value) => value.status !== "complete" || value.requestId !== binding.request.id,
    )
  )
    throw new Error("AMBLE_STUDIO_DEPENDENCY_INVENTORY_INVALID");
  const retained = new Map();
  for (const value of observations)
    for (const module of value.modules) {
      if (module.realPath && sha256(readFileSync(module.realPath)) !== module.sha256)
        throw new Error("AMBLE_STUDIO_SOURCE_CHANGED_DURING_BUILD");
      if (module.package?.name && module.realPath?.replaceAll("\\", "/").includes("/node_modules/"))
        retained.set(module.package.root, module.package);
    }
  const notices = [
    "Amble browser client — bundled dependency notices",
    readFileSync(join(repository, "legal/licenses/paseo.txt"), "utf8"),
    readFileSync(join(app, "MODIFICATIONS.md"), "utf8"),
  ];
  for (const [directory, pkg] of [...retained].sort((a, b) => a[1].name.localeCompare(b[1].name))) {
    const metadata = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
    notices.push(`${pkg.name}@${pkg.version}\n${readRuntimeLicense(directory, metadata)}`);
  }
  files.set("assets/studio-third-party-notices.txt", Buffer.from(notices.join("\n\n")));
}

function installBoundFiles(candidate, files, inventory, inventoryPath) {
  const staged = join(candidate, "studio");
  mkdirSync(staged);
  for (const [name, bytes] of files) {
    const target = join(staged, name);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
  }
  verifyStudioInventory(inventory, (name) => readFileSync(join(staged, name)));
  writeFileSync(
    join(candidate, "studio-inventory.json"),
    JSON.stringify(inventory, null, 2) + "\n",
  );
  mkdirSync(join(root, "dist"), { recursive: true });
  const destination = join(root, "dist/studio");
  const next = join(root, "dist", `.studio-next-${Date.now()}`);
  cpSync(staged, next, { recursive: true, errorOnExist: true, force: false });
  verifyStudioInventory(inventory, (name) => readFileSync(join(next, name)));
  const previous = join(root, "dist", `.studio-previous-${Date.now()}`);
  if (existsSync(destination)) renameSync(destination, previous);
  try {
    renameSync(next, destination);
  } catch {
    if (existsSync(previous)) renameSync(previous, destination);
    throw new Error("AMBLE_STUDIO_BUILD_INSTALL_FAILED");
  }
  const nextInventory = `${inventoryPath}.next`;
  writeFileSync(nextInventory, JSON.stringify(inventory, null, 2) + "\n");
  renameSync(nextInventory, inventoryPath);
  if (existsSync(previous)) {
    cpSync(previous, join(candidate, "previous-generated-studio"), { recursive: true });
    const checked = resolve(previous);
    if (
      !checked.startsWith(resolve(root, "dist") + "/") &&
      !checked.startsWith(resolve(root, "dist") + "\\")
    )
      throw new Error("AMBLE_STUDIO_BUILD_CLEANUP_TARGET_INVALID");
    rmSync(checked, { recursive: true });
  }
}

export async function buildStudioAssets() {
  const evidence = studioExportEvidence(
    repository,
    process.env.AMBLE_VSCODE_BUILD_EVIDENCE_DIRECTORY ??
      process.env.LYRE_VSCODE_BUILD_EVIDENCE_DIRECTORY,
  );
  const digest = studioSourceDigest();
  const inventoryPath = join(root, "dist/studio-inventory.json");
  const cached = readCachedBundle(inventoryPath, digest);
  if (cached) return cached;
  const candidate = evidence.candidate;
  mkdirSync(candidate, { recursive: true });
  const output = join(candidate, "export");
  const binding = createInventoryRequest({
    directory: join(candidate, "metro-inventory"),
    outputDirectory: output,
    foundationDirectory: app,
    requiredFiles: [],
    reviewFiles: [
      join(root, "scripts/build-studio.mjs"),
      join(app, "packages/app/metro.config.cjs"),
    ],
    requiredPackages: [],
  });
  // Expo sees only reviewed public configuration and OS tools, never an inherited token/provider environment.
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        [
          "PATH",
          "Path",
          "SystemRoot",
          "SYSTEMROOT",
          "WINDIR",
          "TEMP",
          "TMP",
          "HOME",
          "USERPROFILE",
          "APPDATA",
          "LOCALAPPDATA",
          "COMSPEC",
          "ComSpec",
          "PATHEXT",
        ].includes(key) ||
        ["EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY"].includes(key),
    ),
  );
  Object.assign(environment, {
    EXPO_NO_DOTENV: "1",
    EXPO_NO_TELEMETRY: "1",
    PASEO_WEB_PLATFORM: "vscode",
    CI: "1",
    // The full Studio web export outgrows Node's default ~4 GB heap and aborts mid-bundle.
    NODE_OPTIONS: "--max-old-space-size=8192",
    AMBLE_BROWSER_INVENTORY_REQUEST: binding.requestFile,
  });
  const started = Date.now();
  const result = spawnSync(
    process.execPath,
    [
      join(app, "node_modules/expo/bin/cli"),
      "export",
      "--clear",
      "--platform",
      "web",
      "--max-workers",
      "1",
      "--output-dir",
      output,
    ],
    {
      cwd: join(app, "packages/app"),
      env: environment,
      encoding: "utf8",
      maxBuffer: 32 * 1024 ** 2,
    },
  );
  writeFileSync(join(candidate, "export.log"), (result.stdout ?? "") + (result.stderr ?? ""));
  writeFileSync(
    join(candidate, "export-receipt.json"),
    JSON.stringify(
      { durationMs: Date.now() - started, exitCode: result.status, sourceDigest: digest },
      null,
      2,
    ),
  );
  if (evidence.appendReleaseLedger)
    appendFileSync(
      join(repository, "docs/releases/release-test-ledger.md"),
      `\nVS Code Studio export ${relative(repository, candidate).replaceAll("\\", "/")}: ${Date.now() - started} ms, exit ${result.status}; source ${digest}; source-change validation occurs after staging. Private export log/receipt are excluded from the VSIX.\n`,
    );
  if (result.error || result.status !== 0) throw new Error("AMBLE_STUDIO_EXPORT_FAILED");
  await build({
    absWorkingDir: root,
    entryPoints: ["src/studio/asset-rewrite.ts"],
    outfile: join(candidate, "asset-rewrite.mjs"),
    bundle: true,
    format: "esm",
    platform: "node",
  });
  const rewrites = await import(pathToFileURL(join(candidate, "asset-rewrite.mjs")).href);
  const files = readStudioExport(output);
  addRuntimeNotices(files, binding);
  const html = files.get("index.html").toString("utf8");
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/giu)].map((match) =>
    match[1].replace(/^\//, ""),
  );
  const styles = [
    ...html.matchAll(
      /<link\b(?=[^>]*\brel=["']stylesheet["'])[^>]*\bhref=["']([^"']+)["'][^>]*>/giu,
    ),
  ].map((match) => match[1].replace(/^\//, ""));
  if (/<script\b(?![^>]*\bsrc=)[^>]*>\s*\S/iu.test(html))
    throw new Error("AMBLE_STUDIO_INLINE_SCRIPT_DENIED");
  for (const [name, bytes] of files) {
    if (name.endsWith(".js"))
      files.set(
        name,
        Buffer.from(rewrites.rewriteStudioJavaScriptAssetRoots(bytes.toString("utf8"))),
      );
    else if (name.endsWith(".css"))
      files.set(
        name,
        Buffer.from(rewrites.rewriteStudioCssAssetRoots(bytes.toString("utf8"), name)),
      );
  }
  const bootstrap = await build({
    absWorkingDir: root,
    entryPoints: ["src/studio/browser-entry.ts"],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    sourcemap: false,
    legalComments: "inline",
  });
  files.set("studio-bootstrap.js", Buffer.from(bootstrap.outputFiles[0].contents));
  const bundle = { version: 1, scripts, styles, bootstrap: "studio-bootstrap.js" };
  files.set("manifest.json", Buffer.from(JSON.stringify(bundle, null, 2) + "\n"));
  const inventory = createStudioInventory(files, bundle, digest);
  inventory.connectOrigins = publicAccountConfiguration() ? [publicAccountConfiguration().url] : [];
  if (studioSourceDigest() !== digest) throw new Error("AMBLE_STUDIO_SOURCE_CHANGED_DURING_BUILD");
  installBoundFiles(candidate, files, inventory, inventoryPath);
  console.log(`Bundled Studio: ${files.size} bound assets.`);
  return inventory;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  await buildStudioAssets();
