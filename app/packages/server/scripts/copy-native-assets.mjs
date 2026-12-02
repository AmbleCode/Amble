import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const NATIVE_XCTEST_FILES = [
  "AmblePreview.xcodeproj/project.pbxproj",
  "AmblePreview.xcodeproj/xcshareddata/xcschemes/AmblePreview.xcscheme",
  "AmblePreviewTests.swift",
];
const MAX_FILE_BYTES = 512 * 1024;
const MANIFEST_NAME = "xctest-preview.manifest.json";
function isWithin(root, candidate) {
  const relative = path.relative(root, candidate);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative))
  );
}
async function assertNoSymlinkPath(target) {
  const absolute = path.resolve(target);
  const parsed = path.parse(absolute);
  let current = parsed.root;
  const segments = absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
  for (const segment of segments) {
    current = path.join(current, segment);
    try {
      const stat = await lstat(current);
      if (stat.isSymbolicLink()) throw new Error(`NATIVE_ASSET_SYMLINK:${current}`);
    } catch (error) {
      if (error?.code === "ENOENT") break;
      throw error;
    }
  }
}
async function assertDestinationFile(filePath) {
  try {
    const stat = await lstat(filePath);
    if (stat.isSymbolicLink() || !stat.isFile())
      throw new Error(`NATIVE_ASSET_DESTINATION_INVALID:${filePath}`);
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

async function walk(root, current = root, result = []) {
  const entries = await readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    const absolute = path.join(current, entry.name);
    const relative = path.relative(root, absolute).replaceAll(path.sep, "/");
    if (entry.isSymbolicLink()) throw new Error(`NATIVE_ASSET_SYMLINK:${relative}`);
    if (entry.isDirectory()) await walk(root, absolute, result);
    else if (entry.isFile()) result.push(relative);
    else throw new Error(`NATIVE_ASSET_INVALID:${relative}`);
  }
  return result;
}

async function digestFile(filePath) {
  const stat = await lstat(filePath);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE_BYTES)
    throw new Error(`NATIVE_ASSET_INVALID:${filePath}`);
  const bytes = await readFile(filePath);
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error(`NATIVE_ASSET_INVALID:${filePath}`);
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
}

export async function copyNativeAssets({ sourceRoot, destinationRoot }) {
  const source = path.resolve(sourceRoot);
  const destination = path.resolve(destinationRoot);
  const expectedSuffix = path.join(
    "features",
    "app-development",
    "native-app-preview",
    "native",
    "xctest-preview",
  );
  const normalizedDestination = destination.toLowerCase();
  if (
    !normalizedDestination.endsWith(expectedSuffix.toLowerCase()) ||
    isWithin(source, destination) ||
    isWithin(destination, source)
  )
    throw new Error("NATIVE_ASSET_DESTINATION_INVALID");
  await assertNoSymlinkPath(source);
  await assertNoSymlinkPath(path.dirname(destination));
  const files = (await walk(source)).sort();
  const expected = [...NATIVE_XCTEST_FILES].sort();
  if (files.length !== expected.length || files.some((file, index) => file !== expected[index]))
    throw new Error("NATIVE_ASSET_INVENTORY_MISMATCH");
  await assertNoSymlinkPath(destination);
  let destinationFiles = [];
  let destinationExists = true;
  try {
    destinationFiles = (await walk(destination)).sort();
  } catch (error) {
    if (error?.code === "ENOENT") destinationExists = false;
    else throw error;
  }
  const allowedDestination = [...expected, MANIFEST_NAME].sort();
  if (
    destinationExists &&
    (destinationFiles.length !== allowedDestination.length ||
      destinationFiles.some((file, index) => file !== allowedDestination[index]))
  )
    throw new Error("NATIVE_ASSET_DESTINATION_INVENTORY_MISMATCH");
  await mkdir(destination, { recursive: true });
  await assertNoSymlinkPath(destination);
  const inventory = [];
  for (const relative of expected) {
    const sourcePath = path.join(source, relative);
    const { bytes, sha256 } = await digestFile(sourcePath);
    const outputPath = path.join(destination, relative);
    await assertNoSymlinkPath(path.dirname(outputPath));
    await mkdir(path.dirname(outputPath), { recursive: true });
    await assertNoSymlinkPath(path.dirname(outputPath));
    await assertDestinationFile(outputPath);
    await writeFile(outputPath, bytes, { mode: 0o644 });
    inventory.push({ path: relative, bytes: bytes.byteLength, sha256 });
  }
  const manifest = {
    schemaVersion: 1,
    component: "native-xctest-preview",
    license: "Amble-authored source; no third-party dependencies.",
    files: inventory,
  };
  const manifestPath = path.join(destination, MANIFEST_NAME);
  await assertDestinationFile(manifestPath);
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, {
    mode: 0o644,
  });
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const sourceRoot = path.join(
    packageRoot,
    "src/features/app-development/native-app-preview/native/xctest-preview",
  );
  const destinationRoot = path.join(
    packageRoot,
    "dist/server/features/app-development/native-app-preview/native/xctest-preview",
  );
  await copyNativeAssets({ sourceRoot, destinationRoot });
}
