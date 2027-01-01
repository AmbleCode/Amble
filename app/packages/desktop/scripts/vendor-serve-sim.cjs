/**
 * Builds the pinned serve-sim native addon for live Apple Simulator video and touch, and the
 * helper that runs inside an iPhone Duo Simulator to fold it (Apache-2.0,
 * https://github.com/EvanBacon/serve-sim) into dist/serve-sim-arm64. Both are compiled
 * from the pinned source archive on an Apple silicon Mac with Xcode and Node, so other targets
 * ship without it. The preview falls back to simctl and XCTest where it is absent.
 */
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const REVISION = "828d087752954df74aebd40adbf7f5132c19ce87";
const URL = `https://github.com/EvanBacon/serve-sim/archive/${REVISION}.tar.gz`;
const SHA256 = "87f0865478f5acedc6db4860bee7d511d4c8bffa08546ecde434355c2eace6c1";
const NODE_SWIFT = "1.5.1";
const ADDON = "serve-sim-native.node";
// The guest program that folds and turns an iPhone Duo Simulator.
const DUO_HELPER = "serve-sim-duo-hid";
// serve-sim builds with `swift build --build-system swiftbuild`, which needs Swift 6.2 (Xcode 26).
const MIN_XCODE_MAJOR = 26;

function xcodeVersion(name) {
  const match = /^Xcode_(\d+(?:\.\d+)*)\.app$/.exec(name);
  return match ? match[1].split(".").map(Number) : null;
}

function compareVersions(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Hosted macOS runners default to an older Xcode while keeping newer ones side by side as
 * /Applications/Xcode_<version>.app. When DEVELOPER_DIR is not set, the serve-sim build uses the
 * newest side-by-side Xcode that has the swiftbuild build system; otherwise the environment is
 * left alone.
 */
function serveSimBuildEnv(env, applications = "/Applications", readdir = fs.readdirSync) {
  if (env.DEVELOPER_DIR) return env;
  let names;
  try {
    names = readdir(applications);
  } catch {
    return env;
  }
  const newest = names
    .map((name) => ({ name, version: xcodeVersion(name) }))
    .filter((entry) => entry.version && entry.version[0] >= MIN_XCODE_MAJOR)
    .sort((a, b) => compareVersions(b.version, a.version))[0];
  if (!newest) return env;
  return { ...env, DEVELOPER_DIR: path.join(applications, newest.name, "Contents", "Developer") };
}

async function vendorServeSim(arch, desktop = path.resolve(__dirname, "..")) {
  if (arch !== "arm64" || process.platform !== "darwin") return;
  const target = path.join(desktop, "dist", `serve-sim-${arch}`);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "amble-serve-sim-"));
  try {
    const response = await fetch(URL);
    if (!response.ok) throw new Error(`serve-sim download failed: ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== SHA256)
      throw new Error("serve-sim archive does not match its pinned checksum.");
    fs.writeFileSync(path.join(scratch, "serve-sim.tar.gz"), bytes);
    execFileSync("tar", ["-xzf", "serve-sim.tar.gz", "--strip-components=1"], {
      cwd: scratch,
      stdio: "inherit",
    });
    const pkg = path.join(scratch, "packages", "serve-sim");
    // The addon only needs node-swift's sources, so its install scripts are not run.
    execFileSync(
      "npm",
      ["install", "--ignore-scripts", "--no-audit", "--no-fund", `node-swift@${NODE_SWIFT}`],
      { cwd: scratch, stdio: "inherit" },
    );
    fs.mkdirSync(path.join(pkg, "node_modules"), { recursive: true });
    fs.cpSync(
      path.join(scratch, "node_modules", "node-swift"),
      path.join(pkg, "node_modules", "node-swift"),
      { recursive: true },
    );
    const env = { ...serveSimBuildEnv(process.env), SERVE_SIM_ARCH: "arm64" };
    execFileSync("bash", [path.join(pkg, "Sources", "SimNative", "build.sh")], {
      cwd: pkg,
      stdio: "inherit",
      env,
    });
    const duoOut = path.join(pkg, "dist", "simduo");
    execFileSync("bash", [path.join(pkg, "Sources", "SimDuoHID", "build.sh"), duoOut], {
      cwd: pkg,
      stdio: "inherit",
      env,
    });
    const duoHelper = path.join(duoOut, DUO_HELPER);
    if (!fs.existsSync(duoHelper)) throw new Error("serve-sim did not produce its Duo helper.");
    const built = path.join(pkg, "dist", "native", ADDON);
    if (!fs.existsSync(built)) throw new Error("serve-sim did not produce its addon.");
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(target, { recursive: true });
    fs.copyFileSync(built, path.join(target, ADDON));
    fs.copyFileSync(duoHelper, path.join(target, DUO_HELPER));
    fs.chmodSync(path.join(target, DUO_HELPER), 0o755);
    fs.copyFileSync(
      path.join(desktop, "assets", "serve-sim-LICENSE.txt"),
      path.join(target, "LICENSE"),
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

module.exports = { vendorServeSim, serveSimBuildEnv };
