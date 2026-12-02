// Stages the pinned Open Computer Use helper for one target platform.
//
// The helper ships inside every installed Amble, so it cannot depend on a
// global npm install or a runtime download. This script fetches the exact
// published tarball, verifies its npm integrity, and copies only the files the
// target platform runs into a build directory that electron-builder ships as
// the `computer-use` extraResource.
const crypto = require("node:crypto");
const fs = require("node:fs");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const tar = require("tar");

const VERSION = "1.1.3";
const TARBALL_URL = `https://registry.npmjs.org/open-computer-use/-/open-computer-use-${VERSION}.tgz`;
// sha512 of the published tarball; a changed upstream payload fails the build.
const INTEGRITY =
  "sha512-pQZd9ua/70QExMxLVVLpgE5Q25j8aZTcM7n/jBWko2nUoZPtA1Fi/p2BjGnX/Hqk04xcdu/AtAb4SDkvqGeITg==";

const ARCH_DIRECTORY = { x64: "amd64", arm64: "arm64" };
const MAC_BUNDLE = "Open Computer Use.app";
const LEGAL_FILES = ["LICENSE", "THIRD_PARTY_NOTICES.md"];

function assertSupported(platform, arch) {
  if (platform === "darwin") return;
  if (platform === "win32" || platform === "linux") {
    if (!ARCH_DIRECTORY[arch]) {
      throw new Error(`Open Computer Use has no ${platform}/${arch} runtime.`);
    }
    return;
  }
  throw new Error(`Open Computer Use has no ${platform} runtime.`);
}

/** Source path inside the extracted npm package. */
function packageSourcePath(platform, arch) {
  if (platform === "darwin") return path.join("dist", MAC_BUNDLE);
  const directory = ARCH_DIRECTORY[arch];
  if (platform === "win32") {
    return path.join("dist", "windows", directory, "open-computer-use.exe");
  }
  return path.join("dist", "linux", directory, "open-computer-use");
}

/** Destination path inside the staged `computer-use` resource directory. */
function stagedDestinationPath(platform) {
  if (platform === "darwin") return MAC_BUNDLE;
  if (platform === "win32") return "open-computer-use.exe";
  return "open-computer-use";
}

function cacheFile() {
  return path.join(
    os.tmpdir(),
    "amble-build-cache",
    "computer-use",
    `open-computer-use-${VERSION}.tgz`,
  );
}

function verifyIntegrity(file) {
  const actual = `sha512-${crypto.createHash("sha512").update(fs.readFileSync(file)).digest("base64")}`;
  if (actual !== INTEGRITY) {
    throw new Error(
      `Open Computer Use ${VERSION} failed its integrity check. Expected ${INTEGRITY}, got ${actual}.`,
    );
  }
}

function download(url, destination, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) {
      reject(new Error(`Too many redirects fetching ${url}`));
      return;
    }
    https
      .get(url, (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          download(response.headers.location, destination, redirects + 1).then(resolve, reject);
          return;
        }
        if (status !== 200) {
          response.resume();
          reject(new Error(`Fetching ${url} failed with HTTP ${status}.`));
          return;
        }
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        const temporary = `${destination}.download`;
        const output = fs.createWriteStream(temporary);
        response.pipe(output);
        output.on("finish", () => {
          output.close(() => {
            fs.renameSync(temporary, destination);
            resolve();
          });
        });
        output.on("error", reject);
      })
      .on("error", reject);
  });
}

async function ensureTarball() {
  const file = cacheFile();
  if (fs.existsSync(file)) {
    verifyIntegrity(file);
    return file;
  }
  console.log(`Downloading Open Computer Use ${VERSION} into the build cache.`);
  await download(TARBALL_URL, file);
  verifyIntegrity(file);
  return file;
}

function readStagedVersion(outDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(outDir, "version.json"), "utf8"));
  } catch {
    return null;
  }
}

/**
 * Idempotent for unchanged inputs, so a repeated build reuses a prepared
 * resource directory. Different version, integrity, platform or arch rebuilds.
 */
async function stageComputerUse({ platform, arch, outDir }) {
  assertSupported(platform, arch);
  const identity = { version: VERSION, integrity: INTEGRITY, platform, arch };
  const existing = readStagedVersion(outDir);
  if (
    existing &&
    existing.version === identity.version &&
    existing.integrity === identity.integrity &&
    existing.platform === identity.platform &&
    existing.arch === identity.arch &&
    fs.existsSync(path.join(outDir, stagedDestinationPath(platform)))
  ) {
    console.log(`Open Computer Use ${VERSION} already staged for ${platform}/${arch}.`);
    return outDir;
  }

  const tarball = await ensureTarball();
  const extractRoot = fs.mkdtempSync(path.join(os.tmpdir(), "amble-ocu-"));
  try {
    await tar.x({ file: tarball, cwd: extractRoot });
    const packageRoot = path.join(extractRoot, "package");
    const source = path.join(packageRoot, packageSourcePath(platform, arch));
    if (!fs.existsSync(source)) {
      throw new Error(
        `Open Computer Use ${VERSION} is missing ${packageSourcePath(platform, arch)}.`,
      );
    }

    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const destination = path.join(outDir, stagedDestinationPath(platform));
    fs.cpSync(source, destination, { recursive: true });
    if (platform === "linux") fs.chmodSync(destination, 0o755);

    for (const name of LEGAL_FILES) {
      const legalSource = path.join(packageRoot, name);
      if (fs.existsSync(legalSource)) fs.copyFileSync(legalSource, path.join(outDir, name));
    }
    fs.writeFileSync(path.join(outDir, "version.json"), `${JSON.stringify(identity, null, 2)}\n`);
    console.log(`Staged Open Computer Use ${VERSION} for ${platform}/${arch} at ${outDir}.`);
    return outDir;
  } finally {
    fs.rmSync(extractRoot, { recursive: true, force: true });
  }
}

module.exports = {
  INTEGRITY,
  VERSION,
  packageSourcePath,
  readStagedVersion,
  stageComputerUse,
  stagedDestinationPath,
};

if (require.main === module) {
  const argv = process.argv.slice(2);
  const read = (flag) => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const platform = read("--platform");
  const arch = read("--arch");
  const outDir = read("--out");
  if (!platform || !arch || !outDir) {
    console.error("Usage: node stage-computer-use.cjs --platform <p> --arch <a> --out <dir>");
    process.exit(2);
  }
  stageComputerUse({ platform, arch, outDir: path.resolve(outDir) }).catch((error) => {
    console.error(`Open Computer Use staging failed: ${error.message}`);
    process.exit(1);
  });
}
