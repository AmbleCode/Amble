// Amble-owned packaging (named Amble since 2026-11-06): native network prompts use the
// app's reviewed purpose text.
const { execFileSync } = require("node:child_process");
const { readdirSync } = require("node:fs");
const path = require("node:path");

function plist(args) {
  return execFileSync("/usr/bin/plutil", args, { encoding: "utf8" }).trim();
}

function applyMacPermissionDescriptions(appPath) {
  const contents = path.join(appPath, "Contents");
  const main = path.join(contents, "Info.plist");
  const description = plist(["-extract", "NSLocalNetworkUsageDescription", "raw", "-o", "-", main]);
  const services = plist(["-extract", "NSBonjourServices", "json", "-o", "-", main]);
  if (!description.startsWith("Amble ") || /paseo|lyre/i.test(description)) {
    throw new Error("The macOS local network purpose must identify Amble.");
  }
  const frameworks = path.join(contents, "Frameworks");
  const helpers = readdirSync(frameworks, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.endsWith(".app"))
    .map((entry) => path.join(frameworks, entry.name, "Contents", "Info.plist"));
  for (const file of [main, ...helpers]) {
    const name = plist(["-extract", "CFBundleDisplayName", "raw", "-o", "-", file]);
    if (!name.startsWith("Amble") || /paseo|lyre/i.test(name)) {
      throw new Error(
        "The macOS app and helpers must identify Amble, not an earlier product name.",
      );
    }
  }
  // Electron helpers can originate discovery traffic. Set their purpose before
  // signing; keep executable names, bundle IDs, entitlements and permissions intact.
  for (const file of helpers) {
    plist(["-replace", "NSLocalNetworkUsageDescription", "-string", description, file]);
    plist(["-replace", "NSBonjourServices", "-json", services, file]);
  }
  return helpers.length;
}

module.exports = { applyMacPermissionDescriptions };
