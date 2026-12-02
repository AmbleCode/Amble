import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { acquireSpeechFiles, downloadSpeechArchive } from "./acquire-speech-runtime.mjs";
import {
  downloadAndPrepareSpeechRuntime,
  prepareSpeechRuntime,
} from "./prepare-speech-runtime.mjs";

const target = "linux-x64";
const digest = (bytes, algorithm = "sha256") => createHash(algorithm).update(bytes).digest("hex");

for (const [macTarget, expected] of [
  ["darwin-arm64", /NATIVE_SPEECH_PAYLOAD_UNQUALIFIED/],
  ["darwin-x64", /NATIVE_SPEECH_PAYLOAD_UNQUALIFIED/],
]) {
  test(`canonical ${macTarget} cannot download unqualified or local-only native bytes`, async () => {
    const descriptor = JSON.parse(
      await readFile(
        new URL(
          "../src/server/speech/providers/local/sherpa/native-runtime/source.json",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    let downloads = 0;
    await assert.rejects(
      acquireSpeechFiles({
        target: macTarget,
        descriptor,
        // Admission must fail before touching directories or starting a download.
        downloadArchive: async () => {
          downloads++;
        },
      }),
      expected,
    );
    assert.equal(downloads, 0);
  });
}

async function fixture(t, { duplicate = false, link = false } = {}) {
  const temporaryParent = await realpath(os.tmpdir());
  const root = await mkdtemp(path.join(temporaryParent, "amble-speech-acquire-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const noTts = path.join(root, "no-tts");
  const stock = path.join(root, "stock");
  const destination = path.join(root, "selected");
  const workDirectory = path.join(root, "work");
  const runtimeDirectory = path.join(root, "runtime");
  for (const dir of [noTts, stock, destination, workDirectory, runtimeDirectory]) await mkdir(dir);
  const members = [
    { name: "libsherpa-onnx-c-api.so", content: Buffer.from("reviewed recognizer/VAD core") },
    { name: "libonnxruntime.so", content: Buffer.from("reviewed ONNX library") },
    { name: "sherpa-onnx.node", content: Buffer.from("reviewed addon") },
  ];
  for (const file of members)
    await writeFile(
      path.join(file.name.endsWith(".node") ? stock : noTts, file.name),
      file.content,
    );
  // The real npm archive includes the very companion that must never be staged.
  await writeFile(path.join(stock, "libsherpa-onnx-c-api.so"), "GPL stock eSpeak companion");
  await mkdir(path.join(noTts, "espeak-ng-data"));
  await writeFile(path.join(noTts, "espeak-ng-data", "voices"), "must not be selected");
  if (duplicate) {
    await mkdir(path.join(noTts, "duplicate"));
    await writeFile(path.join(noTts, "duplicate", members[0].name), members[0].content);
  }
  const archive = path.join(root, "no-tts.tar.gz");
  const addonArchive = path.join(root, "addon.tgz");
  execFileSync("tar", ["-czf", archive, "-C", root, "no-tts", ...(duplicate ? ["no-tts"] : [])], {
    windowsHide: true,
  });
  if (link) {
    // Append a hard link to a fresh uncompressed tar without requiring symlink privileges.
    const header = Buffer.alloc(512);
    header.write("no-tts/" + members[0].name);
    header.write("0000644\0", 100);
    header.write("0000000\0", 108);
    header.write("0000000\0", 116);
    header.write("00000000000\0", 124);
    header.write("00000000000\0", 136);
    header.fill(32, 148, 156);
    header.write("1", 156);
    header.write("libonnxruntime.so", 157);
    header.write("ustar\0", 257);
    header.write("00", 263);
    header.write(
      [...header]
        .reduce((a, b) => a + b, 0)
        .toString(8)
        .padStart(6, "0") + "\0 ",
      148,
    );
    await writeFile(archive, Buffer.concat([header, Buffer.alloc(1024)]));
  }
  execFileSync("tar", ["-czf", addonArchive, "-C", root, "stock"], { windowsHide: true });
  const descriptor = {
    schemaVersion: 1,
    sherpaVersion: "2.0.3",
    targets: {
      [target]: {
        qualification: "qualified",
        archiveUrl: "https://example.test/no-tts",
        archiveSha256: digest(await readFile(archive)),
        addonArchiveUrl: "https://example.test/addon",
        addonArchiveSha512: digest(await readFile(addonArchive), "sha512"),
        files: members.map(({ name, content }) => ({
          name,
          bytes: content.length,
          sha256: digest(content),
        })),
        archiveMembers: Object.fromEntries(
          members.map(({ name }) => [
            name,
            `${name.endsWith(".node") ? "stock" : "no-tts"}/${name}`,
          ]),
        ),
      },
    },
  };
  let downloads = 0;
  const downloadArchive = async (url, output) => {
    downloads++;
    await copyFile(url.endsWith("addon") ? addonArchive : archive, output);
  };
  await writeFile(path.join(runtimeDirectory, "source.json"), JSON.stringify(descriptor));
  return {
    root,
    descriptor,
    workDirectory,
    destination,
    runtimeDirectory,
    downloadArchive,
    downloads: () => downloads,
  };
}

test("acquires exact reviewed members and excludes stock companion and data", async (t) => {
  const f = await fixture(t);
  await acquireSpeechFiles({ target, ...f });
  assert.equal(f.downloads(), 2);
  assert.deepEqual(
    (await readdir(f.destination)).sort(),
    f.descriptor.targets[target].files.map((file) => file.name).sort(),
  );
  assert.equal(
    (await readFile(path.join(f.destination, "libsherpa-onnx-c-api.so"))).toString(),
    "reviewed recognizer/VAD core",
  );
});

const failureCodes = new Map([
  ["archive", /ARCHIVE_HASH_MISMATCH/],
  ["addonArchive", /ARCHIVE_HASH_MISMATCH/],
  ["member", /MEMBER_HASH_MISMATCH/],
  ["duplicate", /MEMBER_AMBIGUOUS/],
  ["link", /MEMBER_NOT_REGULAR/],
  ["pending", /PAYLOAD_UNQUALIFIED/],
]);

test("redirected corrupt archive bytes are terminal and never retried or staged", async (t) => {
  const f = await fixture(t);
  let requests = 0;
  await assert.rejects(
    acquireSpeechFiles({
      ...f,
      target,
      downloadArchive: (url, output) =>
        downloadSpeechArchive(url, output, {
          fetchArchive: async () => {
            requests++;
            const response = new Response("corrupt CDN response");
            Object.defineProperty(response, "url", { value: "https://cdn.example.test/archive" });
            Object.defineProperty(response, "redirected", { value: true });
            return response;
          },
          waitForRetry: async () => {
            assert.fail("integrity failure retried");
          },
        }),
    }),
    /NATIVE_SPEECH_ARCHIVE_HASH_MISMATCH/,
  );
  assert.equal(requests, 1);
  assert.deepEqual(await readdir(f.destination), []);
});

for (const failure of failureCodes.keys()) {
  test(`denies ${failure} before admitting a native payload`, async (t) => {
    const f = await fixture(t, { duplicate: failure === "duplicate", link: failure === "link" });
    const record = f.descriptor.targets[target];
    if (failure === "archive") record.archiveSha256 = "0".repeat(64);
    if (failure === "addonArchive") record.addonArchiveSha512 = "0".repeat(128);
    if (failure === "member") record.files[0].sha256 = "0".repeat(64);
    if (failure === "pending") record.qualification = "pending";
    const expected = failureCodes.get(failure);
    assert.ok(expected);
    await assert.rejects(acquireSpeechFiles({ target, ...f }), expected);
    if (failure === "pending") assert.equal(f.downloads(), 0);
  });
}

test("reuses valid prepared inputs and refuses changed inputs without fetching", async (t) => {
  const f = await fixture(t);
  await acquireSpeechFiles({ target, ...f });
  await prepareSpeechRuntime({
    target,
    sourceDirectory: f.destination,
    runtimeDirectory: f.runtimeDirectory,
  });
  const acquire = () => {
    throw new Error("must not fetch");
  };
  const prepared = await downloadAndPrepareSpeechRuntime(target, {
    runtimeDirectory: f.runtimeDirectory,
    acquire,
  });
  await writeFile(path.join(prepared, "sherpa-onnx.node"), "changed");
  await assert.rejects(
    downloadAndPrepareSpeechRuntime(target, { runtimeDirectory: f.runtimeDirectory, acquire }),
    /PAYLOAD_HASH_MISMATCH/,
  );
});

test("failed acquisition removes only its owned temporary tree and admits no target", async (t) => {
  const f = await fixture(t);
  let ownedTemporary;
  const acquire = async ({ workDirectory }) => {
    ownedTemporary = path.dirname(workDirectory);
    await writeFile(path.join(workDirectory, "partial"), "partial");
    throw new Error("download failed");
  };
  await assert.rejects(
    downloadAndPrepareSpeechRuntime(target, { runtimeDirectory: f.runtimeDirectory, acquire }),
    /download failed/,
  );
  await assert.rejects(readdir(ownedTemporary), { code: "ENOENT" });
  await assert.rejects(readdir(path.join(f.runtimeDirectory, "assets", target)), {
    code: "ENOENT",
  });
  assert.equal((await readdir(f.runtimeDirectory)).includes("source.json"), true);
});

test("failed staging is removed and preserves unrelated files before a successful retry", async (t) => {
  const f = await fixture(t);
  await acquireSpeechFiles({ target, ...f });
  const assets = path.join(f.runtimeDirectory, "assets");
  await mkdir(assets);
  await writeFile(path.join(assets, "unrelated"), "preserve");
  let copies = 0;
  const copyNativeFile = async (source, output) => {
    if (++copies === 2) throw new Error("copy failed");
    return copyFile(source, output);
  };
  await assert.rejects(
    prepareSpeechRuntime({
      target,
      sourceDirectory: f.destination,
      runtimeDirectory: f.runtimeDirectory,
      copyNativeFile,
    }),
    /copy failed/,
  );
  assert.deepEqual(await readdir(assets), ["unrelated"]);
  const prepared = await prepareSpeechRuntime({
    target,
    sourceDirectory: f.destination,
    runtimeDirectory: f.runtimeDirectory,
  });
  assert.equal((await readdir(prepared)).length, 3);
  assert.equal((await readFile(path.join(assets, "unrelated"))).toString(), "preserve");
});
