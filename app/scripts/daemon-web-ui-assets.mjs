import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  lstatSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  realpathSync,
} from "node:fs";
import { join, dirname, basename, isAbsolute } from "node:path";
import { createRequire, isBuiltin } from "node:module";
import { brotliDecompressSync, gunzipSync } from "node:zlib";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const WEB_UI_RECEIPT = "web-ui-build.json";
export const WEB_UI_PUBLIC_FILES = [
  "index.html",
  "robots.txt",
  "pwa-icon-512.png",
  "pwa-icon-192.png",
  "pwa-icon-maskable-512.png",
  "pwa-icon-maskable-192.png",
  "manifest.json",
  "fonts/source-sans-3.woff2",
  "fonts/source-sans-3-italic.woff2",
  "apple-touch-icon.png",
  "amble-logo.png",
  "amble-media-worker.js",
  "amble-push-worker.js",
  "archive-preview/decoder.js",
  "archive-preview/libarchive.wasm",
  "archive-preview/native-decoder.html",
  "archive-preview/manifest.json",
];

export function webUiPublicCopies(directory) {
  const actual = [];
  const visit = (prefix) => {
    for (const name of readdirSync(join(directory, prefix))) {
      const relative = prefix ? `${prefix}/${name}` : name;
      const stat = lstatSync(join(directory, relative));
      if (stat.isSymbolicLink()) throw new Error("WEB_UI_PUBLIC_LINK_DENIED");
      if (stat.isDirectory()) visit(relative);
      else if (stat.isFile()) actual.push(relative);
      else throw new Error("WEB_UI_PUBLIC_FILE_DENIED");
    }
  };
  visit("");
  if (JSON.stringify(actual.sort()) !== JSON.stringify([...WEB_UI_PUBLIC_FILES].sort()))
    throw new Error("WEB_UI_PUBLIC_MANIFEST_CHANGED: review public sources before export");
  return WEB_UI_PUBLIC_FILES.filter((name) => name !== "index.html").map((output) => ({
    file: join(directory, output),
    output,
    kind:
      {
        "archive-preview/decoder.js": "archive-preview-script",
        "amble-media-worker.js": "client-media-script",
        "amble-push-worker.js": "client-push-script",
      }[output] ?? "reviewed-copy",
  }));
}

/** Bind the installed export/transform packages and their resolved dependency closure. */
export function webUiToolchainFiles(foundation) {
  const files = new Set([process.execPath]),
    packages = new Set();
  const visit = (name, from, optional = false) => {
    if (isBuiltin(name)) return;
    const require = createRequire(from);
    const candidate = require.resolve
      .paths(name)
      ?.map((base) => join(base, name, "package.json"))
      .find((file) => existsSync(file));
    if (!candidate) {
      if (optional) return;
      throw new Error("WEB_UI_TOOLCHAIN_PACKAGE_MISSING");
    }
    const metadata = realpathSync(candidate);
    const directory = dirname(metadata);
    if (packages.has(directory)) return;
    packages.add(directory);
    const walk = (path) => {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        if (["node_modules", ".git", ".cache"].includes(entry.name)) continue;
        const file = join(path, entry.name);
        if (entry.isSymbolicLink()) throw new Error("WEB_UI_TOOLCHAIN_LINK_DENIED");
        if (entry.isDirectory()) walk(file);
        else if (entry.isFile()) files.add(file);
      }
    };
    walk(directory);
    const manifest = JSON.parse(readFileSync(metadata, "utf8"));
    for (const dependency of Object.keys(manifest.dependencies ?? {}))
      visit(dependency, metadata, Object.hasOwn(manifest.optionalDependencies ?? {}, dependency));
    for (const dependency of Object.keys(manifest.optionalDependencies ?? {}))
      visit(dependency, metadata, true);
    for (const dependency of Object.keys(manifest.peerDependencies ?? {}))
      visit(dependency, metadata, true);
  };
  for (const name of [
    "@expo/cli",
    "@expo/metro-config",
    "metro",
    "metro-transform-worker",
    "@babel/core",
    "babel-preset-expo",
    "react-native-unistyles",
  ])
    visit(name, join(foundation, "package.json"));
  return [...files].sort();
}

/** Export only the reviewed production configuration; never load ambient dotenv files. */
export function webUiExportEnvironment(source = process.env) {
  const allowed = new Set([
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
  ]);
  const environment = Object.fromEntries(
    Object.entries(source).filter(([key]) => allowed.has(key)),
  );
  const url = source.EXPO_PUBLIC_SUPABASE_URL;
  const key = source.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url || key) {
    if (
      !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url ?? "") ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? "") ||
      key.length > 8192
    )
      throw new Error("WEB_UI_PUBLIC_ACCOUNT_CONFIG_INVALID");
    Object.assign(environment, {
      EXPO_PUBLIC_SUPABASE_URL: url,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    });
  }
  return Object.assign(environment, {
    EXPO_NO_DOTENV: "1",
    EXPO_NO_TELEMETRY: "1",
    CI: "1",
    NODE_ENV: "production",
    BABEL_ENV: "production",
    APP_VARIANT: "production",
    PASEO_WEB_PLATFORM: "web",
  });
}

/** Bind authored inputs, build tooling and the compiled libraries Metro consumes. */
export function webUiSourceDigest(foundation) {
  const repository = dirname(foundation);
  const names = execFileSync(
    "git",
    [
      "ls-files",
      "-z",
      "--",
      "app/packages",
      "app/scripts",
      "app/patches",
      "app/plugins",
      "app/package.json",
      "app/package-lock.json",
      "app/tsconfig.json",
      "scripts",
      "legal",
      "package.json",
      "pnpm-lock.yaml",
    ],
    {
      cwd: repository,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  )
    .split("\0")
    .filter(Boolean);
  const sources = new Set(
    names.filter((name) => !name.endsWith(".md") || name.startsWith("legal/")),
  );
  sources.add("app/MODIFICATIONS.md");
  sources.add("app/scripts/build-daemon-web-ui.mjs");
  sources.add("app/scripts/daemon-web-ui-assets.mjs");
  const inputs = [...sources]
    .sort()
    .map((name) => [name, sha256(readFileSync(join(repository, name)))]);
  const environment = Object.entries(webUiExportEnvironment())
    .filter(([key]) =>
      /^EXPO_|^(?:CI|APP_VARIANT|PASEO_WEB_PLATFORM|BABEL_ENV|NODE_ENV)$/.test(key),
    )
    .sort(([a], [b]) => a.localeCompare(b));
  inputs.push(["build-environment", sha256(JSON.stringify(environment))]);
  return sha256(JSON.stringify(inputs));
}

function inventory(directory) {
  const files = [];
  const visit = (prefix) => {
    for (const name of readdirSync(join(directory, prefix)).sort()) {
      const relative = prefix ? `${prefix}/${name}` : name;
      const file = join(directory, relative);
      const stat = lstatSync(file);
      if (stat.isSymbolicLink()) throw new Error("WEB_UI_ASSET_LINK_DENIED");
      if (stat.isDirectory()) visit(relative);
      else {
        if (!stat.isFile()) throw new Error("WEB_UI_ASSET_TYPE_DENIED");
        const bytes = readFileSync(file);
        files.push({ path: relative, bytes: bytes.length, sha256: sha256(bytes) });
      }
    }
  };
  visit("");
  const html = readFileSync(join(directory, "index.html"), "utf8");
  const paths = new Set(files.map((file) => file.path));
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((match) =>
    match[1].replace(/^\//, ""),
  );
  if (!scripts.length || scripts.some((name) => !paths.has(name)))
    throw new Error("WEB_UI_BROWSER_ENTRY_MISSING");
  return files;
}

export function webUiCompiledDigest(foundation) {
  return sha256(
    JSON.stringify(
      ["protocol", "relay", "highlight", "client", "plugin", "expo-two-way-audio"].map((name) => {
        const directory = join(
          foundation,
          "packages",
          name,
          name === "expo-two-way-audio" ? "build" : "dist",
        );
        const files = [];
        const visit = (prefix) => {
          for (const entry of readdirSync(join(directory, prefix)).sort()) {
            const relative = prefix ? `${prefix}/${entry}` : entry;
            const file = join(directory, relative);
            const stat = lstatSync(file);
            if (stat.isSymbolicLink()) throw new Error("WEB_UI_COMPILED_INPUT_LINK_DENIED");
            if (stat.isDirectory()) visit(relative);
            else if (stat.isFile() && !relative.endsWith(".map"))
              files.push([relative, sha256(readFileSync(file))]);
          }
        };
        visit("");
        return [name, files];
      }),
    ),
  );
}

export function assertWebUiInputsUnchanged(foundation, sourceDigest, compiledDigest) {
  if (
    sourceDigest !== webUiSourceDigest(foundation) ||
    compiledDigest !== webUiCompiledDigest(foundation)
  )
    throw new Error("WEB_UI_INPUT_CHANGED_DURING_EXPORT");
}

/** Reuse Metro's actual serialized module/asset/tool observations, kept outside public output. */
export function recordWebUiMetroInputs(foundation, binding) {
  const { request, requestFile, requestSha256 } = binding;
  if (sha256(readFileSync(requestFile)) !== requestSha256)
    throw new Error("WEB_UI_INVENTORY_REQUEST_CHANGED");
  const observations = readdirSync(request.directory)
    .filter((name) => /^observation-.*\.json$/.test(name))
    .map((name) => JSON.parse(readFileSync(join(request.directory, name), "utf8")));
  if (
    !observations.length ||
    observations.some(
      (value) =>
        value.requestId !== request.id ||
        value.requestSha256 !== requestSha256 ||
        value.status !== "complete" ||
        value.platform !== "web" ||
        value.environment !== "client",
    )
  )
    throw new Error("WEB_UI_METRO_INVENTORY_INVALID");
  const files = new Map();
  const add = (file) => {
    if (
      !isAbsolute(file.realPath) ||
      !/^[a-f0-9]{64}$/.test(file.sha256) ||
      sha256(readFileSync(file.realPath)) !== file.sha256
    )
      throw new Error("WEB_UI_OBSERVED_INPUT_CHANGED");
    if (files.has(file.realPath) && files.get(file.realPath) !== file.sha256)
      throw new Error("WEB_UI_OBSERVED_INPUT_CHANGED");
    files.set(file.realPath, file.sha256);
  };
  if (!observations.some((value) => value.artifacts?.some((artifact) => artifact.type === "js")))
    throw new Error("WEB_UI_SERIALIZED_JS_MISSING");
  for (const file of [
    ...request.toolFiles,
    ...request.reviewFiles,
    ...request.requiredFiles,
    ...(request.copiedFiles ?? []),
    ...(request.generatedFiles ?? []).flatMap((entry) => entry.sources),
  ])
    add(file);
  for (const observation of observations) {
    for (const module of observation.modules) {
      if (module.realPath) add(module);
      if (module.package)
        add({
          realPath: join(module.package.root, "package.json"),
          sha256: module.package.manifestSha256,
        });
    }
    for (const asset of observation.assetInputs) for (const file of asset.files) add(file);
  }
  const directory = join(dirname(foundation), "output/daemon-web-ui");
  mkdirSync(directory, { recursive: true });
  const name = `inputs-${request.id}.json`;
  const bytes = Buffer.from(
    JSON.stringify(
      {
        files: [...files]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([realPath, digest]) => ({ realPath, sha256: digest })),
      },
      null,
      2,
    ) + "\n",
  );
  writeFileSync(join(directory, name), bytes, { flag: "wx" });
  writeFileSync(
    join(directory, "latest.json"),
    JSON.stringify({ file: name, sha256: sha256(bytes) }) + "\n",
  );
  return sha256(bytes);
}

export function verifyWebUiMetroInputs(foundation, receipt) {
  const directory = join(dirname(foundation), "output/daemon-web-ui");
  const latest = JSON.parse(readFileSync(join(directory, "latest.json"), "utf8"));
  if (
    basename(latest.file) !== latest.file ||
    !/^inputs-[a-f0-9-]+\.json$/.test(latest.file) ||
    latest.sha256 !== receipt.inputBindingSha256
  )
    throw new Error("WEB_UI_PRIVATE_INPUT_BINDING_INVALID");
  const bytes = readFileSync(join(directory, latest.file));
  if (sha256(bytes) !== receipt.inputBindingSha256)
    throw new Error("WEB_UI_PRIVATE_INPUT_BINDING_INVALID");
  for (const file of JSON.parse(bytes).files)
    if (sha256(readFileSync(file.realPath)) !== file.sha256)
      throw new Error("WEB_UI_OBSERVED_INPUT_CHANGED");
}

export function recordWebUiBuild(
  serverDist,
  sourceDigest,
  compiledDigest,
  inputBindingSha256,
  qualifiedFiles,
) {
  const directory = join(serverDist, "web-ui");
  const files = inventory(directory);
  const expected = new Map();
  for (const file of qualifiedFiles) {
    expected.set(file.path, file.sha256);
    if (/\.(?:html|js|css|json|svg|map)$/.test(file.path)) {
      expected.set(`${file.path}.br`, file.sha256);
      expected.set(`${file.path}.gz`, file.sha256);
    }
  }
  if (files.length !== expected.size) throw new Error("WEB_UI_FINALIZED_FILE_SET_CHANGED");
  for (const file of files) {
    const bytes = readFileSync(join(directory, file.path));
    let decoded = bytes;
    if (file.path.endsWith(".br")) decoded = brotliDecompressSync(bytes);
    else if (file.path.endsWith(".gz")) decoded = gunzipSync(bytes);
    if (expected.get(file.path) !== sha256(decoded))
      throw new Error("WEB_UI_FINALIZED_FILE_BYTES_CHANGED");
  }
  const result = {
    schemaVersion: 1,
    sourceDigest,
    compiledDigest,
    inputBindingSha256,
    files,
  };
  writeFileSync(join(serverDist, WEB_UI_RECEIPT), JSON.stringify(result, null, 2) + "\n");
  return result;
}

/** Missing, older or changed renderer bytes must fail before any npm staging. */
export function verifyWebUiBuild(serverDist, sourceDigest, compiledDigest) {
  let receipt;
  try {
    receipt = JSON.parse(readFileSync(join(serverDist, WEB_UI_RECEIPT), "utf8"));
  } catch {
    throw new Error(
      "WEB_UI_BUILD_REQUIRED: run npm run build:daemon-web-ui from the selected source",
    );
  }
  if (
    receipt.schemaVersion !== 1 ||
    !/^[a-f0-9]{64}$/.test(receipt.sourceDigest) ||
    !/^[a-f0-9]{64}$/.test(receipt.compiledDigest) ||
    !/^[a-f0-9]{64}$/.test(receipt.inputBindingSha256) ||
    receipt.sourceDigest !== sourceDigest ||
    receipt.compiledDigest !== compiledDigest
  )
    throw new Error("WEB_UI_BUILD_STALE: source or compiled browser dependencies changed");
  if (JSON.stringify(receipt.files) !== JSON.stringify(inventory(join(serverDist, "web-ui"))))
    throw new Error("WEB_UI_BUILD_BYTES_CHANGED");
  return receipt;
}
