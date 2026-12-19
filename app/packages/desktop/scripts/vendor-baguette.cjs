/**
 * Stages the pinned baguette release for CarPlay Simulator preview (Apache-2.0,
 * https://github.com/tddworks/baguette) as dist/baguette-arm64. Upstream builds
 * Apple silicon only, so other targets ship without it.
 */
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const VERSION = "0.6.0";
const NAME = `baguette-v${VERSION}-macOS-arm64`;
const URL = `https://github.com/tddworks/baguette/releases/download/v${VERSION}/baguette_v${VERSION}_macOS_arm64.tar.gz`;
const SHA256 = "7d609ac62ed22de380c8c01b4720b50ab97b57922a2172b0dc1abde53ed2e963";
const RESOURCES = "Baguette_Baguette.bundle/Contents/Resources";
// Never redistributed: the release carries a CarPlay accessory private key and
// certificate. The Apple device models and plugins are not used by Amble.
const EXCLUDED = ["CarPlayIdentity", "Models3D", "Plugins"].map((name) => `${RESOURCES}/${name}`);
const PRIVATE_KEY = /\.(?:pk8|p7b|p12|pem|key)$/iu;

function pruneBaguette(root) {
  for (const relative of EXCLUDED)
    fs.rmSync(path.join(root, relative), { recursive: true, force: true });
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (PRIVATE_KEY.test(entry.name))
        throw new Error(`Refusing to package key material from baguette: ${entry.name}`);
    }
  };
  walk(root);
}

async function vendorBaguette(arch, desktop = path.resolve(__dirname, "..")) {
  if (arch !== "arm64") return;
  const target = path.join(desktop, "dist", `baguette-${arch}`);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "amble-baguette-"));
  try {
    const response = await fetch(URL);
    if (!response.ok) throw new Error(`baguette download failed: ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== SHA256)
      throw new Error("baguette archive does not match its pinned checksum.");
    fs.writeFileSync(path.join(scratch, "baguette.tar.gz"), bytes);
    execFileSync("tar", ["-xzf", "baguette.tar.gz"], { cwd: scratch, stdio: "inherit" });
    pruneBaguette(path.join(scratch, NAME));
    fs.copyFileSync(
      path.join(desktop, "assets", "baguette-LICENSE.txt"),
      path.join(scratch, NAME, "LICENSE"),
    );
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(path.join(scratch, NAME), target, { recursive: true });
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

module.exports = { vendorBaguette, pruneBaguette };
