import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { cp, lstat, mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const localRelative = "server/speech/providers/local";
const localSource = path.join(serverRoot, "src", localRelative);
// Single source of truth: the desktop release check reads the same file.
const vendorPins = JSON.parse(
  await readFile(path.join(localSource, "kokoro/vendor-pins.json"), "utf8"),
);

async function assertTreeUnlinked(root) {
  const info = await lstat(root);
  if (info.isSymbolicLink()) throw new Error("SPEECH_SOURCE_LINKED");
  if (info.isDirectory()) {
    for (const name of await readdir(root)) await assertTreeUnlinked(path.join(root, name));
  } else if (!info.isFile()) throw new Error("SPEECH_SOURCE_INVALID");
}

async function assertDestinationParentsUnlinked(destination) {
  const absolute = path.resolve(destination);
  const root = path.parse(absolute).root;
  let current = root;
  for (const segment of absolute.slice(root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    try {
      if ((await lstat(current)).isSymbolicLink()) throw new Error("SPEECH_DESTINATION_LINKED");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}

export async function copySpeechAssets() {
  const vendor = path.join(localSource, "kokoro/vendor");
  await assertTreeUnlinked(vendor);
  for (const [relative, hash] of Object.entries(vendorPins)) {
    if (
      createHash("sha256")
        .update(await readFile(path.join(vendor, relative)))
        .digest("hex") !== hash
    )
      throw new Error("SPEECH_VENDOR_HASH_MISMATCH");
  }
  const nativeSource = path.join(localSource, "sherpa/native-runtime");
  await assertTreeUnlinked(nativeSource);
  const descriptor = JSON.parse(await readFile(path.join(nativeSource, "source.json"), "utf8"));
  const require = createRequire(import.meta.url);
  const { verifyNativeSpeechPayload } = require(path.join(nativeSource, "integrity.cjs"));
  const assets = path.join(nativeSource, "assets");
  let targets = [];
  try {
    targets = await readdir(assets);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  for (const target of targets)
    verifyNativeSpeechPayload(path.join(assets, target), target, descriptor);
  for (const layout of ["server", "src"]) {
    const destination = path.join(serverRoot, "dist", layout, localRelative);
    await assertDestinationParentsUnlinked(destination);
    await mkdir(destination, { recursive: true });
    for (const relative of ["kokoro/vendor", "kokoro/assets", "sherpa/native-runtime"]) {
      await assertDestinationParentsUnlinked(path.join(destination, relative));
      await cp(path.join(localSource, relative), path.join(destination, relative), {
        recursive: true,
        filter: (source) => !/\.(test|spec)\.ts$/.test(source),
      });
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await copySpeechAssets();
