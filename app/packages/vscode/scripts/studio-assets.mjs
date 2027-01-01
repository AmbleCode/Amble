import { createHash } from "node:crypto";
import {
  lstatSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { join, dirname } from "node:path";
import rules from "../../../../scripts/lib/packaged-personal-data.cjs";

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const binary = /\.(?:png|jpe?g|gif|webp|ico|woff2?|ttf|otf|mp3|mp4|wav|wasm)$/i;
// Expo splits routes into lazy chunks named after the route: `[agentId]-<hash>.js`,
// `[...rest]-<hash>.js` and `+not-found-<hash>.js`. Only that exact shape may carry `[`, `]` or `+`.
const asset =
  /^(?:index\.html|(?:studio-)?bootstrap\.js|amble-media-worker\.js|manifest\.json|favicon\.ico|archive-preview\/(?:decoder\.js|libarchive\.wasm)|_expo\/static\/js\/web\/(?:\+?[A-Za-z0-9_-]+|\[(?:\.\.\.)?[A-Za-z0-9_-]+\])-[a-f0-9]{32}\.js|(?:_expo|assets|fonts)\/[A-Za-z0-9_./@()~ -]+\.(?:js|css|json|txt|html|svg|png|jpe?g|gif|webp|ico|woff2?|ttf|otf|mp3|mp4|wav|wasm))$/;
const omittedPublic = new Set([
  "robots.txt",
  "metadata.json",
  "manifest.json",
  "apple-touch-icon.png",
  "pwa-icon-192.png",
  "pwa-icon-512.png",
  "pwa-icon-maskable-192.png",
  "pwa-icon-maskable-512.png",
  // The browser notification worker only runs on the hosted web app.
  "amble-push-worker.js",
  // The hosted site serves this for the image in the sign-in email.
  "amble-logo.png",
  // Native viewers embed these separately; the web reader loads only decoder.js and WASM.
  "archive-preview/manifest.json",
  "archive-preview/native-decoder.html",
]);

export function validateStudioAsset(name, bytes) {
  if (
    typeof name !== "string" ||
    !asset.test(name) ||
    name.includes("\\") ||
    name.split("/").some((part) => part === ".." || part === "." || !part) ||
    rules.forbiddenPackagePath(name)
  )
    throw new Error("AMBLE_STUDIO_ASSET_PATH_DENIED");
  if (!bytes.length || bytes.length > 48 * 1024 ** 2)
    throw new Error("AMBLE_STUDIO_ASSET_SIZE_DENIED");
  if (!binary.test(name) && rules.sensitiveTextKinds(bytes.toString("utf8")).length)
    throw new Error("AMBLE_STUDIO_ASSET_PRIVATE_DATA");
}

/** Walk only a producer-owned export; never follow symlinks into developer state. */
export function readStudioExport(directory) {
  const result = new Map();
  const visit = (prefix) => {
    for (const entry of readdirSync(join(directory, prefix), { withFileTypes: true })) {
      const name = prefix ? `${prefix}/${entry.name}` : entry.name;
      const path = join(directory, name);
      if (lstatSync(path).isSymbolicLink()) throw new Error("AMBLE_STUDIO_ASSET_LINK_DENIED");
      if (entry.isDirectory()) {
        visit(name);
        continue;
      }
      if (!entry.isFile()) throw new Error("AMBLE_STUDIO_ASSET_PATH_DENIED");
      if (omittedPublic.has(name)) continue;
      const bytes = readFileSync(path);
      validateStudioAsset(name, bytes);
      result.set(name, bytes);
    }
  };
  visit("");
  if (!result.has("index.html")) throw new Error("AMBLE_STUDIO_EXPORT_MISSING");
  return result;
}

/** Relative source/build binding and an exact file inventory; no machine paths or secrets. */
export function createStudioInventory(files, bundle, sourceDigest) {
  if (!/^[a-f0-9]{64}$/.test(sourceDigest)) throw new Error("AMBLE_STUDIO_SOURCE_BINDING_INVALID");
  for (const [name, bytes] of files) validateStudioAsset(name, bytes);
  if (
    bundle.version !== 1 ||
    !Array.isArray(bundle.scripts) ||
    !bundle.scripts.length ||
    !Array.isArray(bundle.styles) ||
    !files.has(bundle.bootstrap) ||
    [...bundle.scripts, bundle.bootstrap].some(
      (name) => !name.endsWith(".js") || !files.has(name),
    ) ||
    bundle.styles.some((name) => !name.endsWith(".css") || !files.has(name))
  )
    throw new Error("AMBLE_STUDIO_BUNDLE_INVALID");
  return {
    version: 1,
    sourceDigest,
    bundle,
    files: [...files]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, bytes]) => ({ path, size: bytes.length, sha256: sha256(bytes) })),
  };
}

export function verifyStudioInventory(inventory, read) {
  if (
    inventory?.version !== 1 ||
    !/^[a-f0-9]{64}$/.test(inventory.sourceDigest) ||
    !Array.isArray(inventory.files) ||
    !inventory.files.length ||
    inventory.files.length > 4096
  )
    throw new Error("AMBLE_STUDIO_INVENTORY_INVALID");
  const files = new Map();
  for (const item of inventory.files) {
    if (files.has(item.path)) throw new Error("AMBLE_STUDIO_INVENTORY_INVALID");
    const bytes = read(item.path);
    validateStudioAsset(item.path, bytes);
    if (item.size !== bytes.length || item.sha256 !== sha256(bytes))
      throw new Error("AMBLE_STUDIO_ASSET_BINDING_MISMATCH");
    files.set(item.path, bytes);
  }
  createStudioInventory(files, inventory.bundle, inventory.sourceDigest);
  return files;
}

/** Destination must be fresh. Changing source never overwrites a frozen candidate. */
export function writeStudioExport(source, destination, inventory) {
  mkdirSync(destination, { recursive: false });
  verifyStudioInventory(inventory, (name) => readFileSync(join(source, name)));
  for (const item of inventory.files) {
    const target = join(destination, item.path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(source, item.path), target);
  }
  writeFileSync(join(destination, "inventory.json"), JSON.stringify(inventory, null, 2) + "\n");
}
