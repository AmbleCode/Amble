import { promisify } from "node:util";
import { requireTool } from "./tooling.mjs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { verifyVsixEntries } from "../../vscode/scripts/audit-vsix.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const inventory = new Map(
  [
    "package.json",
    "README.md",
    "CHANGELOG.md",
    "LICENSE.txt",
    "THIRD-PARTY-NOTICES.txt",
    "dist/extension.cjs",
    "media/view.js",
    "media/view.css",
    "media/amble.svg",
    "assets/icon.png",
  ].map((source) => [
    `extension/${["README.md", "CHANGELOG.md"].includes(source) ? source.toLowerCase() : source}`,
    source,
  ]),
);
export const maximumEntryBytes = 8 * 1024 * 1024;
export async function boundedEntry(stream) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;
    if (bytes > maximumEntryBytes) {
      stream.destroy();
      throw new Error("AMBLE_VSIX_ENTRY_TOO_LARGE");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export function verify(entries, manifest, readSource) {
  for (const content of entries.values())
    if (content.length > maximumEntryBytes) throw new Error("AMBLE_VSIX_ENTRY_TOO_LARGE");
  // Reuse the existing private-data rules, required XML identity/asset checks, and byte binding.
  verifyVsixEntries(
    entries,
    manifest,
    readSource,
    null,
    // vsce adds these two generated entries to every package; they have no source file.
    new Map([
      ...inventory,
      ["[Content_Types].xml", undefined],
      ["extension.vsixmanifest", undefined],
    ]),
  );
  const packaged = JSON.parse(entries.get("extension/package.json").toString("utf8"));
  if (
    manifest.name !== "amble-agents" ||
    manifest.publisher !== "lyrestudio" ||
    JSON.stringify(packaged.extensionDependencies) !==
      JSON.stringify(manifest.extensionDependencies) ||
    !manifest.extensionDependencies?.includes("lyrestudio.amble-studio")
  )
    throw new Error("AMBLE_VSIX_IDENTITY_MISMATCH");
}
function nextArchiveEntry(zip) {
  return new Promise((resolveEntry, reject) => {
    const cleanup = () => {
      zip.off("entry", entry);
      zip.off("end", end);
      zip.off("error", error);
    };
    const entry = (value) => {
      cleanup();
      resolveEntry(value);
    };
    const end = () => {
      cleanup();
      resolveEntry(null);
    };
    const error = (failure) => {
      cleanup();
      reject(failure);
    };
    zip.once("entry", entry);
    zip.once("end", end);
    zip.once("error", error);
    zip.readEntry();
  });
}
export async function audit(target) {
  const yauzl = requireTool("yauzl").module;
  const entries = new Map();
  const zip = await promisify(yauzl.open)(target, { lazyEntries: true });
  try {
    for (;;) {
      const entry = await nextArchiveEntry(zip);
      if (!entry) break;
      const name = entry.fileName;
      if (
        entries.has(name) ||
        entry.uncompressedSize > maximumEntryBytes ||
        (!inventory.has(name) && !["[Content_Types].xml", "extension.vsixmanifest"].includes(name))
      )
        throw new Error("AMBLE_VSIX_UNEXPECTED_ENTRY");
      const stream = await promisify(zip.openReadStream.bind(zip))(entry);
      entries.set(name, await boundedEntry(stream));
    }
  } finally {
    zip.close();
  }
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  verify(entries, manifest, (source) => readFileSync(join(root, source)));
  const requireVsce = createRequire(requireTool("@vscode/vsce").resolve());
  const { createDefaultProcessors, processFiles } = requireVsce("./package.js");
  const generated = await processFiles(
    createDefaultProcessors(manifest, { cwd: root, dependencies: false }),
    [...inventory].map(([path, source]) => ({ path, localPath: join(root, source) })),
  );
  for (const name of ["[Content_Types].xml", "extension.vsixmanifest"])
    if (hash(entries.get(name)) !== hash(generated.find((file) => file.path === name).contents))
      throw new Error("AMBLE_VSIX_XML_MISMATCH");
  const receipt = {
    passed: true,
    identity: `${manifest.publisher}.${manifest.name}`,
    version: manifest.version,
    sha256: hash(readFileSync(target)),
    files: Object.fromEntries([...entries].map(([name, content]) => [name, hash(content)])),
    qualification:
      "inventory, identity, private-data and byte binding; installed/release acceptance remains required",
  };
  writeFileSync(`${target}.audit.json`, JSON.stringify(receipt, null, 2));
  return receipt;
}
