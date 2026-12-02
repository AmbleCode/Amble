const { withDangerousMod } = require("@expo/config-plugins");
const { createHash } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const DOCUMENTS = Object.freeze([
  "third-party-notices.txt",
  "HeadTTS-English-LICENSE.txt",
  "CMUdict-NOTICE.txt",
  "PASEO-LICENSE.txt",
  "Orca-LICENSE.txt",
  "OpenDots-LICENSE.txt",
  "expo-two-way-audio-LICENSE.txt",
  "astro-LICENSE.txt",
  "DeskPad-LICENSE.txt",
  "third-party-notices.generated.txt",
]);

function invalidAssets() {
  return new Error("LEGAL_ASSETS_INVALID: regenerate the approved app legal assets");
}

async function copyLegalAssets(projectRoot, androidRoot) {
  const source = path.join(projectRoot, "assets", "legal");
  const assets = new Map();
  // Read only this fixed allowlist. Manifest provenance is descriptive, never a path input.
  try {
    const manifestBytes = await fs.readFile(path.join(source, "manifest.json"));
    const manifest = JSON.parse(manifestBytes.toString("utf8"));
    if (
      manifest.schemaVersion !== 1 ||
      manifest.coverage !== "identified-components-only" ||
      !Array.isArray(manifest.files) ||
      manifest.files.length !== DOCUMENTS.length
    ) {
      throw invalidAssets();
    }
    for (const file of DOCUMENTS) {
      const entries = manifest.files.filter((entry) => entry?.file === file);
      const entry = entries[0];
      if (
        entries.length !== 1 ||
        typeof entry.source !== "string" ||
        !entry.source.length ||
        !Number.isSafeInteger(entry.bytes) ||
        entry.bytes < 0 ||
        typeof entry.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(entry.sha256)
      ) {
        throw invalidAssets();
      }
      const bytes = await fs.readFile(path.join(source, file));
      if (
        bytes.length !== entry.bytes ||
        createHash("sha256").update(bytes).digest("hex") !== entry.sha256
      ) {
        throw invalidAssets();
      }
      assets.set(file, bytes);
    }
    assets.set("manifest.json", manifestBytes);
  } catch {
    throw invalidAssets();
  }

  // Validate the entire set before writing anything; leave all other native assets alone.
  const destination = path.join(androidRoot, "app", "src", "main", "assets", "legal");
  await fs.mkdir(destination, { recursive: true });
  for (const [file, bytes] of assets) {
    await fs.writeFile(path.join(destination, file), bytes);
  }
}

module.exports = function withLegalAssets(config) {
  return withDangerousMod(config, [
    "android",
    async (result) => {
      await copyLegalAssets(result.modRequest.projectRoot, result.modRequest.platformProjectRoot);
      return result;
    },
  ]);
};
module.exports.copyLegalAssets = copyLegalAssets;
