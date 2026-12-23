import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { afterEach, beforeAll, expect, test } from "vitest";
import type { ImageInputStagingOwner } from "../features/file-previews/image-input/index.js";
import { pngCrc } from "../features/file-previews/image-input/preflight.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "./test-utils/paseo-daemon.js";
import { removeTempDirSync } from "../test-utils/temp-dir.js";

// Linux has no private image-input helper: startup still succeeds and staging denies.
const supported =
  (process.platform === "win32" && process.arch === "x64") || process.platform === "darwin";
const server = path.resolve(import.meta.dirname, "../..");
const helper = path.join(
  server,
  "dist/server/features/file-previews/image-input/native",
  process.platform === "darwin" ? "macos/ImageInputFiles" : "windows/ImageInputFiles.exe",
);

const homes: string[] = [];
let daemon: TestPaseoDaemon | undefined;

beforeAll(() => {
  if (!supported || fs.existsSync(helper)) return;
  const built = spawnSync(
    process.execPath,
    [path.join(server, "src/features/file-previews/image-input/build-native.mjs")],
    { encoding: "utf8" },
  );
  expect(built.status, built.stderr).toBe(0);
});

afterEach(async () => {
  await daemon?.close();
  daemon = undefined;
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

// The helpers refuse linked and short-name paths, which a temporary folder may use.
function createHome(): string {
  const home = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "amble-image-"));
  homes.push(home);
  return home;
}

function pngImage() {
  const chunk = (type: string, data: Buffer) => {
    const bytes = Buffer.concat([Buffer.alloc(4), Buffer.from(type), data, Buffer.alloc(4)]);
    bytes.writeUInt32BE(data.length);
    bytes.writeUInt32BE(pngCrc(bytes.subarray(4, -4)), bytes.length - 4);
    return bytes;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1);
  header.writeUInt32BE(1, 4);
  header.set([8, 6], 8);
  const bytes = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, 255, 0, 0, 255]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return { type: "image" as const, mimeType: "image/png", data: bytes.toString("base64") };
}

// The owner the daemon's own startup handed to its agent manager, not one a test composed.
function startedStaging(started: TestPaseoDaemon): ImageInputStagingOwner {
  return Reflect.get(started.daemon.agentManager, "imageInputStaging") as ImageInputStagingOwner;
}

test("daemon startup stages a private image file and removes it on shutdown", async () => {
  const paseoHomeRoot = createHome();
  daemon = await createTestPaseoDaemon({ paseoHomeRoot, cleanup: false });
  const root = path.join(daemon.paseoHome, "image-input-staging");
  const image = pngImage();
  const lease = startedStaging(daemon).open([image]);

  if (!supported) {
    expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
    return;
  }

  const file = lease.materialize(image).path;
  expect(path.relative(root, file).startsWith("..")).toBe(false);
  expect(fs.readFileSync(file).toString("base64")).toBe(image.data);

  await daemon.close();
  daemon = undefined;
  expect(fs.readdirSync(root)).toEqual([]);
});

test("a staging folder that is not private denies images without stopping the daemon", async () => {
  const paseoHomeRoot = createHome();
  const root = path.join(paseoHomeRoot, ".paseo", "image-input-staging");
  // Inherited permissions on Windows; world-readable on POSIX.
  fs.mkdirSync(root, { recursive: true });
  fs.chmodSync(root, 0o755);
  daemon = await createTestPaseoDaemon({ paseoHomeRoot, cleanup: false });
  const image = pngImage();
  const lease = startedStaging(daemon).open([image]);

  expect(() => lease.materialize(image)).toThrow("IMAGE_ATTACHMENT_STAGING_UNAVAILABLE");
  expect(fs.readdirSync(root)).toEqual([]);
});
