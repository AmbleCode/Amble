const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const asar = require("@electron/asar");
const { SUCCESS } = require("./packaged-image-probe.cjs");

const FEATURE = "node_modules/@getpaseo/server/dist/server/features/file-previews/image-input";
const MODULES = [
  "index.js",
  "input-staging.js",
  "staging-files.js",
  "validation.js",
  "worker-process.js",
  "worker.js",
  "preflight.js",
  "errors.js",
  "redact-input-hints.js",
];
const HELPERS = ["ImageInputHost.exe", "ImageInputFiles.exe"];
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const fail = () => {
  throw new Error("PACKAGED_IMAGE_ARTIFACTS_INVALID");
};

function regularPath(root, relative) {
  let current = root;
  if (!fs.lstatSync(current).isDirectory() || fs.lstatSync(current).isSymbolicLink()) fail();
  const parts = relative.split("/");
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink() || (i < parts.length - 1 ? !stat.isDirectory() : !stat.isFile()))
      fail();
  }
  return current;
}

function regularFile(root, relative) {
  const current = regularPath(root, relative);
  const stat = fs.lstatSync(current);
  if (!stat.size || stat.size > 16 * 1024 * 1024) fail();
  return fs.readFileSync(current);
}

function requireX64Pe(bytes) {
  if (bytes.length < 64 || bytes.readUInt16LE(0) !== 0x5a4d) fail();
  const offset = bytes.readUInt32LE(0x3c);
  if (
    offset < 64 ||
    offset > bytes.length - 26 ||
    bytes.readUInt32LE(offset) !== 0x4550 ||
    bytes.readUInt16LE(offset + 4) !== 0x8664 ||
    bytes.readUInt16LE(offset + 24) !== 0x20b
  )
    fail();
}

// Keep the synchronous producer interface while replaying the release owner's
// asynchronous transform with its staged, locked toolchain. Packaged code is
// never imported or executed, and its manifest alone is never an authority.
function protectedImageHashes(sourceFeaturePath, sourceProtectionPath, readArchive) {
  if (!sourceFeaturePath || !path.isAbsolute(sourceProtectionPath)) fail();
  regularPath(path.dirname(sourceProtectionPath), path.basename(sourceProtectionPath));
  const inputs = MODULES.map((name) => ({
    name,
    source: regularFile(sourceFeaturePath, name).toString("utf8"),
  }));
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      `const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { createRequire } = require("node:module");
const owner = require(process.argv[1]);
const ownerRequire = createRequire(process.argv[1]);
(async () => {
  const entries = [];
  for (const input of JSON.parse(fs.readFileSync(0, "utf8"))) {
    const transformed = await owner.transformJavascript(input.source, {
      name: "server/dist/server/features/file-previews/image-input/" + input.name,
      platform: "node",
      obfuscate: false,
    });
    entries.push({ name: input.name, sha256: createHash("sha256").update(transformed.code).digest("hex") });
  }
  process.stdout.write(JSON.stringify({
    esbuild: ownerRequire("esbuild").version,
    obfuscator: ownerRequire("javascript-obfuscator/package.json").version,
    entries,
  }));
})().catch(() => { process.exitCode = 1; });`,
      sourceProtectionPath,
    ],
    {
      input: JSON.stringify(inputs),
      encoding: "utf8",
      windowsHide: true,
      timeout: Math.max(30_000, Number(process.env.PASEO_DESKTOP_SMOKE_TIMEOUT_MS) || 0),
      maxBuffer: 64 * 1024,
    },
  );
  if (result.error || result.signal || result.status !== 0) fail();
  const expected = JSON.parse(result.stdout);
  const manifest = JSON.parse(readArchive("dist/amble-source-protection.json").toString("utf8"));
  if (
    manifest.schema !== 1 ||
    manifest.esbuild !== expected.esbuild ||
    manifest.obfuscator !== expected.obfuscator ||
    !Array.isArray(manifest.entries) ||
    !Array.isArray(expected.entries) ||
    expected.entries.length !== MODULES.length
  )
    fail();
  return new Map(
    MODULES.map((name, index) => {
      const transformed = expected.entries[index];
      const entries = manifest.entries.filter(
        (entry) => entry?.location === "archive" && entry.path === `${FEATURE}/${name}`,
      );
      if (
        transformed.name !== name ||
        !/^[a-f0-9]{64}$/.test(transformed.sha256) ||
        entries.length !== 1 ||
        entries[0].mode !== "minified" ||
        entries[0].sha256 !== transformed.sha256
      )
        fail();
      return [name, transformed.sha256];
    }),
  );
}

// Release signing appends a certificate table to an x64 PE and rewrites its checksum and security
// directory entry. Everything else must still be the built helper, byte for byte.
function matchesBuiltHelper(packaged, built) {
  if (packaged.equals(built)) return true;
  const optional = packaged.readUInt32LE(0x3c) + 24;
  const checksum = optional + 64;
  const directory = optional + 144;
  const table = packaged.readUInt32LE(directory);
  const size = packaged.readUInt32LE(directory + 4);
  if (!size || table < built.length || table - built.length > 7) return false;
  if (table + size !== packaged.length || built.readUInt32LE(directory + 4)) return false;
  const unsigned = Buffer.from(packaged.subarray(0, table));
  const expected = Buffer.concat([built, Buffer.alloc(table - built.length)]);
  for (const bytes of [unsigned, expected]) {
    bytes.fill(0, checksum, checksum + 4);
    bytes.fill(0, directory, directory + 8);
  }
  return unsigned.equals(expected);
}

function requireImageSource(bytes, name, sourceFeaturePath, protectedHashes) {
  if (protectedHashes) {
    if (hash(bytes) !== protectedHashes.get(name)) fail();
    return;
  }
  if (sourceFeaturePath && !bytes.equals(regularFile(sourceFeaturePath, name))) fail();
}

function auditPackagedImageArtifacts({
  appPath,
  platform,
  arch,
  sourceFeaturePath,
  sourceProtectionPath,
}) {
  try {
    if (
      !(
        (platform === "win32" && arch === "x64") ||
        (platform === "linux" && ["x64", "arm64"].includes(arch))
      )
    )
      fail();
    const resources = path.join(appPath, "resources");
    regularPath(resources, "app.asar");
    const archive = path.join(resources, "app.asar");
    const artifacts = [];
    const readArchive = (name) => {
      const stat = asar.statFile(archive, path.normalize(name), false);
      if (stat.link || stat.files || !stat.size || stat.size > 16 * 1024 * 1024) fail();
      if (stat.unpacked) regularFile(resources, `app.asar.unpacked/${name}`);
      return asar.extractFile(archive, path.normalize(name), false);
    };
    const protectedHashes =
      sourceProtectionPath !== undefined
        ? protectedImageHashes(sourceFeaturePath, sourceProtectionPath, readArchive)
        : undefined;
    for (const name of MODULES) {
      const bytes = readArchive(`${FEATURE}/${name}`);
      requireImageSource(bytes, name, sourceFeaturePath, protectedHashes);
      artifacts.push({ name: `${FEATURE}/${name}`, bytes: bytes.length, sha256: hash(bytes) });
    }
    const server = JSON.parse(readArchive("node_modules/@getpaseo/server/package.json"));
    if (server.type !== "module" || server.dependencies?.sharp !== "0.35.5") fail();
    if (platform === "win32") {
      if (JSON.parse(readArchive("node_modules/sharp/package.json")).version !== "0.35.5") fail();
      for (const name of HELPERS) {
        const relative = `native/windows/${name}`;
        const archiveName = `${FEATURE}/${relative}`;
        if (asar.statFile(archive, path.normalize(archiveName), false).unpacked !== true) fail();
        const bytes = regularFile(resources, `app.asar.unpacked/${archiveName}`);
        requireX64Pe(bytes);
        if (
          sourceFeaturePath &&
          !matchesBuiltHelper(bytes, regularFile(sourceFeaturePath, relative))
        )
          fail();
        artifacts.push({ name: archiveName, bytes: bytes.length, sha256: hash(bytes) });
      }
    }
    return artifacts;
  } catch {
    fail();
  }
}

function removeCompletedProbe(temporary, temporaryParent, platform) {
  if (
    path.dirname(fs.realpathSync.native(temporary)) !== temporaryParent ||
    fs.lstatSync(temporary).isSymbolicLink()
  )
    fail();
  const entries = fs.readdirSync(temporary);
  const inputRoot = path.join(temporary, "inputs");
  if (platform === "win32") {
    if (
      entries.length !== 1 ||
      entries[0] !== "inputs" ||
      fs.lstatSync(inputRoot).isSymbolicLink() ||
      !fs.lstatSync(inputRoot).isDirectory() ||
      fs.readdirSync(inputRoot).length
    )
      fail();
    fs.rmdirSync(inputRoot);
  } else if (entries.length) fail();
  fs.rmdirSync(temporary);
}

function runPackagedImageProbe(
  { appPath, platform = process.platform, arch = process.arch },
  { run = spawnSync, audit = auditPackagedImageArtifacts } = {},
) {
  const artifacts = audit({ appPath, platform, arch });
  const resources = path.join(appPath, "resources");
  const executable = path.join(appPath, platform === "win32" ? "Amble.exe" : "lyre.bin");
  const runnerRelative = "app.asar.unpacked/dist/daemon/node-entrypoint-runner.js";
  regularFile(resources, runnerRelative);
  // The private staging helper refuses shortened 8.3 names, which some Windows TEMP values use.
  const temporaryParent = fs.realpathSync.native(os.tmpdir());
  const temporary = fs.mkdtempSync(path.join(temporaryParent, "amble-packaged-images-"));
  const inputRoot = path.join(temporary, "inputs");
  const result = run(
    executable,
    [
      "--disable-warning=DEP0040",
      path.join(resources, runnerRelative),
      "node-script",
      path.join(__dirname, "packaged-image-probe.cjs"),
      path.join(resources, "app.asar", FEATURE, "index.js"),
      inputRoot,
      platform,
    ],
    {
      cwd: temporary,
      env: {
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
        ELECTRON_RUN_AS_NODE: "1",
        PASEO_NODE_ENV: "production",
        HOME: temporary,
        USERPROFILE: temporary,
        PASEO_HOME: temporary,
        TEMP: temporary,
        TMP: temporary,
      },
      windowsHide: true,
      encoding: "utf8",
      timeout: Math.max(60_000, Number(process.env.PASEO_DESKTOP_SMOKE_TIMEOUT_MS) || 0),
      maxBuffer: 4096,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  // A failed/killed probe keeps its owned synthetic directory for inspection.
  // Never sweep files while native teardown or private ownership is uncertain.
  if (
    result.error ||
    result.status !== 0 ||
    result.signal ||
    result.stderr ||
    result.stdout !== SUCCESS[platform] + "\n"
  )
    throw new Error("PACKAGED_IMAGE_PROBE_FAILED");
  removeCompletedProbe(temporary, temporaryParent, platform);
  return { marker: SUCCESS[platform], artifacts };
}

function smokePackagedImages(options, dependencies) {
  try {
    return runPackagedImageProbe(options, dependencies);
  } catch {
    // Never surface child/native output, source paths or temporary ownership paths.
    throw new Error("PACKAGED_IMAGE_PROBE_FAILED");
  }
}

module.exports = { auditPackagedImageArtifacts, smokePackagedImages, MODULES, HELPERS, FEATURE };
