import { open } from "yauzl";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import rules from "../../../../scripts/lib/packaged-personal-data.cjs";
import { verifyStudioInventory } from "./studio-assets.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const requireVsce = createRequire(import.meta.resolve("@vscode/vsce"));
const { Parser } = requireVsce("xml2js");
const { createDefaultProcessors, processFiles } = requireVsce("./package.js");
const files = new Map([
  ["extension/package.json", "package.json"],
  ["extension/readme.md", "README.md"],
  ["extension/changelog.md", "CHANGELOG.md"],
  ["extension/LICENSE.txt", "LICENSE.txt"],
  ["extension/THIRD-PARTY-NOTICES.txt", "THIRD-PARTY-NOTICES.txt"],
  ["extension/dist/extension.cjs", "dist/extension.cjs"],
  ["extension/assets/icon.png", "assets/icon.png"],
  ["extension/media/amble.svg", "media/amble.svg"],
  ["extension/media/view.css", "media/view.css"],
  ["extension/media/view.js", "media/view.js"],
  ["extension/media/walkthrough/agent.md", "media/walkthrough/agent.md"],
  ["extension/media/walkthrough/agents.md", "media/walkthrough/agents.md"],
  ["extension/media/walkthrough/connect.md", "media/walkthrough/connect.md"],
  ["extension/media/walkthrough/open.md", "media/walkthrough/open.md"],
  ["extension/media/walkthrough/preview.md", "media/walkthrough/preview.md"],
  ["[Content_Types].xml", undefined],
  ["extension.vsixmanifest", undefined],
]);
const hash = (buffer) => createHash("sha256").update(buffer).digest("hex");

function archiveInventory(studio, readSource, inventory = files) {
  const expected = new Map(inventory);
  if (!studio) return expected;
  verifyStudioInventory(studio, (name) => readSource(`dist/studio/${name}`));
  expected.set("extension/dist/studio-inventory.json", "dist/studio-inventory.json");
  for (const item of studio.files)
    expected.set(`extension/dist/studio/${item.path}`, `dist/studio/${item.path}`);
  return expected;
}

async function readArchiveEntry(zip, entry) {
  const stream = await new Promise((accept, reject) =>
    zip.openReadStream(entry, (error, readable) => {
      if (error) return reject(error);
      accept(readable);
    }),
  );
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > 48 * 1024 ** 2) {
      stream.destroy();
      throw new Error("AMBLE_VSIX_ENTRY_TOO_LARGE");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Exact archive inventory, private-data scan and binding to the qualified build outputs. */
export async function auditVsix(target) {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  let studio;
  try {
    studio = JSON.parse(readFileSync(join(root, "dist/studio-inventory.json"), "utf8"));
  } catch {
    throw new Error("AMBLE_STUDIO_INVENTORY_INVALID");
  }
  const expected = archiveInventory(studio, (name) => readFileSync(join(root, name)));
  const entries = new Map();
  const zip = await new Promise((accept, reject) =>
    open(target, { lazyEntries: true }, (error, archive) => {
      if (error) return reject(error);
      accept(archive);
    }),
  );
  try {
    await new Promise((resolveAudit, reject) => {
      zip.on("error", reject);
      zip.on("end", resolveAudit);
      zip.on("entry", (entry) => {
        if (
          !expected.has(entry.fileName) ||
          entries.has(entry.fileName) ||
          entry.uncompressedSize > 48 * 1024 ** 2
        ) {
          reject(new Error("AMBLE_VSIX_UNEXPECTED_ENTRY"));
          return;
        }
        readArchiveEntry(zip, entry)
          .then((content) => {
            entries.set(entry.fileName, content);
            zip.readEntry();
            return undefined;
          })
          .catch(reject);
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  verifyVsixEntries(entries, manifest, undefined, studio);
  const generated = await processFiles(
    createDefaultProcessors(manifest, { cwd: root, dependencies: false }),
    [...expected]
      .filter(([, source]) => source)
      .map(([path, source]) => ({ path, localPath: join(root, source) })),
  );
  for (const name of ["[Content_Types].xml", "extension.vsixmanifest"]) {
    if (hash(entries.get(name)) !== hash(generated.find((file) => file.path === name).contents))
      throw new Error("AMBLE_VSIX_XML_MISMATCH");
  }
  const receipt = {
    passed: true,
    identity: `${manifest.publisher}.${manifest.name}`,
    version: manifest.version,
    sha256: hash(readFileSync(target)),
    entries: [...entries.keys()].sort(),
    runtimeSha256: hash(entries.get("extension/dist/extension.cjs")),
    studioSourceDigest: studio.sourceDigest,
    studioInventorySha256: hash(entries.get("extension/dist/studio-inventory.json")),
  };
  writeFileSync(target.replace(/\.vsix$/i, ".audit.json"), JSON.stringify(receipt, null, 2) + "\n");
  return receipt;
}

export function verifyVsixEntries(
  entries,
  manifest,
  readSource = (source) => readFileSync(join(root, source)),
  studio = null,
  // A companion extension (Amble Agents) verifies against its own exact file list.
  inventory = files,
) {
  const expected = archiveInventory(studio, readSource, inventory);
  if (
    manifest.contributes?.commands?.some((item) => item.command === "amble.openStudio") &&
    !studio
  )
    throw new Error("AMBLE_VSIX_STUDIO_MISSING");
  if ([...entries.keys()].some((name) => !expected.has(name)))
    throw new Error("AMBLE_VSIX_UNEXPECTED_ENTRY");
  if (entries.size !== expected.size) throw new Error("AMBLE_VSIX_MISSING_ENTRY");
  for (const [name, content] of entries) {
    if (rules.forbiddenPackagePath(name)) throw new Error("AMBLE_VSIX_FORBIDDEN_PATH");
    if (!name.endsWith(".png") && rules.sensitiveTextKinds(content.toString("utf8")).length)
      throw new Error("AMBLE_VSIX_PRIVATE_DATA");
    const source = expected.get(name);
    if (
      source &&
      !["package.json", "README.md", "CHANGELOG.md"].includes(source) &&
      hash(content) !== hash(readSource(source))
    )
      throw new Error("AMBLE_VSIX_SOURCE_MISMATCH");
  }
  const packaged = JSON.parse(entries.get("extension/package.json").toString("utf8"));
  for (const key of [
    "name",
    "publisher",
    "version",
    "main",
    "engines",
    "capabilities",
    "contributes",
    "extensionKind",
    "activationEvents",
    "browser",
  ]) {
    if (JSON.stringify(packaged[key]) !== JSON.stringify(manifest[key]))
      throw new Error("AMBLE_VSIX_IDENTITY_MISMATCH");
  }
  verifyManifestXml(entries.get("extension.vsixmanifest"), manifest);
}

function verifyManifestXml(bytes, manifest) {
  const text = bytes.toString("utf8");
  if (text.length > 256 * 1024 || /<!DOCTYPE|<!ENTITY/i.test(text))
    throw new Error("AMBLE_VSIX_XML_INVALID");
  let document, failure;
  new Parser({ explicitArray: false, async: false, strict: true }).parseString(
    text,
    (error, value) => {
      failure = error;
      document = value;
    },
  );
  const packageManifest = document?.PackageManifest;
  const metadata = packageManifest?.Metadata;
  const identity = metadata?.Identity?.$;
  if (
    failure ||
    identity?.Id !== manifest.name ||
    identity.Version !== manifest.version ||
    identity.Publisher !== manifest.publisher
  )
    throw new Error("AMBLE_VSIX_IDENTITY_MISMATCH");
  verifyInstallationMetadata(packageManifest, metadata, manifest);
  verifyAssetManifest(packageManifest, manifest);
  verifyInstallationProperties(metadata, manifest);
}

function verifyInstallationMetadata(packageManifest, metadata, manifest) {
  const targets = [packageManifest.Installation?.InstallationTarget].flat();
  if (targets.length !== 1 || targets[0]?.$?.Id !== "Microsoft.VisualStudio.Code")
    throw new Error("AMBLE_VSIX_XML_MISMATCH");
  if (
    metadata.License !== "extension/LICENSE.txt" ||
    metadata.Icon !== `extension/${manifest.icon ?? "assets/icon.png"}`
  )
    throw new Error("AMBLE_VSIX_XML_MISMATCH");
}
function verifyAssetManifest(packageManifest, manifest) {
  const expectedAssets = new Map([
    ["Microsoft.VisualStudio.Code.Manifest", "extension/package.json"],
    ["Microsoft.VisualStudio.Services.Content.Details", "extension/readme.md"],
    ["Microsoft.VisualStudio.Services.Content.Changelog", "extension/changelog.md"],
    ["Microsoft.VisualStudio.Services.Content.License", "extension/LICENSE.txt"],
    [
      "Microsoft.VisualStudio.Services.Icons.Default",
      `extension/${manifest.icon ?? "assets/icon.png"}`,
    ],
  ]);
  const assets = [packageManifest.Assets?.Asset].flat();
  if (assets.length !== expectedAssets.size) throw new Error("AMBLE_VSIX_XML_MISMATCH");
  for (const asset of assets) {
    if (
      !asset?.$ ||
      expectedAssets.get(asset.$.Type) !== asset.$.Path ||
      asset.$.Addressable !== "true"
    )
      throw new Error("AMBLE_VSIX_XML_MISMATCH");
    expectedAssets.delete(asset.$.Type);
  }
}
function verifyInstallationProperties(metadata, manifest) {
  const properties = new Map(
    [metadata.Properties?.Property].flat().map((item) => [item?.$?.Id, item?.$?.Value]),
  );
  if (
    manifest.engines?.vscode &&
    properties.get("Microsoft.VisualStudio.Code.Engine") !== manifest.engines.vscode
  )
    throw new Error("AMBLE_VSIX_XML_MISMATCH");
  if (
    manifest.extensionKind &&
    properties.get("Microsoft.VisualStudio.Code.ExtensionKind") !== manifest.extensionKind.join(",")
  )
    throw new Error("AMBLE_VSIX_XML_MISMATCH");
}
