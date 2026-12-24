/**
 * Builds the pinned serve-sim native addon for live Apple Simulator video and touch
 * (Apache-2.0, https://github.com/EvanBacon/serve-sim) as dist/serve-sim-arm64. It is compiled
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
const SHA256 =
  "87f0865478f5acedc6db4860bee7d511d4c8bffa08546ecde434355c2eace6c1";
const NODE_SWIFT = "1.5.1";
const ADDON = "serve-sim-native.node";

async function vendorServeSim(arch, desktop = path.resolve(__dirname, "..")) {
  if (arch !== "arm64" || process.platform !== "darwin") return;
  const target = path.join(desktop, "dist", `serve-sim-${arch}`);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "amble-serve-sim-"));
  try {
    const response = await fetch(URL);
    if (!response.ok)
      throw new Error(`serve-sim download failed: ${response.status}`);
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
      [
        "install",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        `node-swift@${NODE_SWIFT}`,
      ],
      { cwd: scratch, stdio: "inherit" },
    );
    fs.mkdirSync(path.join(pkg, "node_modules"), { recursive: true });
    fs.cpSync(
      path.join(scratch, "node_modules", "node-swift"),
      path.join(pkg, "node_modules", "node-swift"),
      { recursive: true },
    );
    execFileSync("bash", [path.join(pkg, "Sources", "SimNative", "build.sh")], {
      cwd: pkg,
      stdio: "inherit",
      env: { ...process.env, SERVE_SIM_ARCH: "arm64" },
    });
    const built = path.join(pkg, "dist", "native", ADDON);
    if (!fs.existsSync(built))
      throw new Error("serve-sim did not produce its addon.");
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(target, { recursive: true });
    fs.copyFileSync(built, path.join(target, ADDON));
    fs.copyFileSync(
      path.join(desktop, "assets", "serve-sim-LICENSE.txt"),
      path.join(target, "LICENSE"),
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

module.exports = { vendorServeSim };
