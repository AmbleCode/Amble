import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as wait } from "node:timers/promises";
import path from "node:path";

const require = createRequire(import.meta.url);
const {
  assertTarget,
  assertUnlinked,
  verifyNativeSpeechPayload,
} = require("../src/server/speech/providers/local/sherpa/native-runtime/integrity.cjs");
const maximumArchiveBytes = 128 * 1024 * 1024;
const retryableStatus = new Set([408, 429, 500, 502, 503, 504]);

async function requestArchive(url, signal, fetchArchive, waitForRetry) {
  let response;
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (signal.aborted) throw new Error("NATIVE_SPEECH_ARCHIVE_DOWNLOAD_FAILED");
    try {
      response = await fetchArchive(url, { signal });
    } catch (error) {
      // Fetch reports network failures as TypeError. Abort and application errors
      // are terminal; do not turn cancellation into another request.
      if (!(error instanceof TypeError) || signal.aborted || attempt === 3)
        throw new Error("NATIVE_SPEECH_ARCHIVE_DOWNLOAD_FAILED", { cause: error });
    }
    if (response?.ok && response.body) return response;
    if (response) {
      await response.body?.cancel().catch(() => undefined);
      if (!retryableStatus.has(response.status))
        throw new Error("NATIVE_SPEECH_ARCHIVE_DOWNLOAD_FAILED");
    }
    if (attempt === 3) throw new Error("NATIVE_SPEECH_ARCHIVE_DOWNLOAD_FAILED");
    await waitForRetry(1000, undefined, { signal });
    response = undefined;
  }
}

// Adapt Sherpa PR #3941's transient-download recovery to the pinned producer.
// Keep one deadline for all attempts; hashes and extraction are checked separately.
export async function downloadSpeechArchive(
  url,
  destination,
  { fetchArchive = fetch, waitForRetry = wait, createDeadline = AbortSignal.timeout } = {},
) {
  if (new URL(url).protocol !== "https:") throw new Error("NATIVE_SPEECH_ARCHIVE_URL_INVALID");
  const signal = createDeadline(120000);
  const response = await requestArchive(url, signal, fetchArchive, waitForRetry);
  let received = 0;
  const bounds = new Transform({
    transform(chunk, _encoding, callback) {
      received += chunk.length;
      callback(
        received > maximumArchiveBytes ? new Error("NATIVE_SPEECH_ARCHIVE_TOO_LARGE") : null,
        chunk,
      );
    },
  });
  const output = createWriteStream(destination, { flags: "wx" });
  let ownedOutput = false;
  output.once("open", () => {
    ownedOutput = true;
  });
  try {
    await pipeline(Readable.fromWeb(response.body), bounds, output, { signal });
  } catch (error) {
    // Never remove a pre-existing destination when exclusive creation failed.
    if (ownedOutput) await unlink(destination);
    throw error;
  }
}

function memberNames(archive) {
  return execFileSync("tar", ["-tf", archive], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    timeout: 30000,
    windowsHide: true,
  })
    .split(/\r?\n/)
    .filter(Boolean);
}

async function selectMembers(archive, files, destination, members) {
  const names = memberNames(archive);
  for (const file of files) {
    const member = members?.[file.name];
    if (
      typeof member !== "string" ||
      member.startsWith("/") ||
      member.includes("\\") ||
      member.split("/").some((part) => !part || part === "." || part === "..") ||
      path.posix.basename(member) !== file.name
    )
      throw new Error("NATIVE_SPEECH_ARCHIVE_MEMBER_DESCRIPTOR_INVALID");
    const candidates = names.filter((name) => name === member);
    if (candidates.length !== 1) throw new Error("NATIVE_SPEECH_ARCHIVE_MEMBER_AMBIGUOUS");
    const detail = execFileSync("tar", ["-tvf", archive, "--", candidates[0]], {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
      timeout: 30000,
      windowsHide: true,
    })
      .trim()
      .split(/\r?\n/);
    if (detail.length !== 1 || !detail[0].startsWith("-"))
      throw new Error("NATIVE_SPEECH_ARCHIVE_MEMBER_NOT_REGULAR");
    // Stream a member to stdout; never extract archive paths or links to the filesystem.
    const bytes = execFileSync("tar", ["-xOf", archive, "--", candidates[0]], {
      maxBuffer: file.bytes + 1024,
      timeout: 30000,
      windowsHide: true,
    });
    if (
      bytes.length !== file.bytes ||
      createHash("sha256").update(bytes).digest("hex") !== file.sha256
    )
      throw new Error("NATIVE_SPEECH_ARCHIVE_MEMBER_HASH_MISMATCH");
    await writeFile(path.join(destination, file.name), bytes, { flag: "wx" });
  }
}

/** Acquire only approved members. The caller owns ordinary, empty work/output directories. */
export async function acquireSpeechFiles({
  target,
  descriptor,
  workDirectory,
  destination,
  downloadArchive = downloadSpeechArchive,
}) {
  const record = assertTarget(target, descriptor); // Pending targets never fetch or stage.
  if (
    !String(record.archiveUrl ?? "").startsWith("https://") ||
    !/^[a-f0-9]{64}$/.test(record.archiveSha256 ?? "") ||
    !String(record.addonArchiveUrl ?? "").startsWith("https://") ||
    !/^[a-f0-9]{128}$/.test(record.addonArchiveSha512 ?? "")
  )
    throw new Error("NATIVE_SPEECH_ARCHIVE_DESCRIPTOR_INVALID");
  for (const directory of [workDirectory, destination]) {
    assertUnlinked(directory);
    if ((await readdir(directory)).length)
      throw new Error("NATIVE_SPEECH_ACQUISITION_DIRECTORY_NOT_EMPTY");
  }
  const addon = record.files.filter((file) => file.name === "sherpa-onnx.node");
  const libraries = record.files.filter((file) => file.name !== "sherpa-onnx.node");
  for (const [name, url, algorithm, expected, files] of [
    ["no-tts.tar.bz2", record.archiveUrl, "sha256", record.archiveSha256, libraries],
    ["addon.tgz", record.addonArchiveUrl, "sha512", record.addonArchiveSha512, addon],
  ]) {
    const archive = path.join(workDirectory, name);
    await downloadArchive(url, archive);
    assertUnlinked(archive);
    const bytes = await readFile(archive);
    if (
      bytes.length > maximumArchiveBytes ||
      createHash(algorithm).update(bytes).digest("hex") !== expected
    )
      throw new Error("NATIVE_SPEECH_ARCHIVE_HASH_MISMATCH");
    // Stock npm companions and demo/header/data members are deliberately never copied.
    await selectMembers(archive, files, destination, record.archiveMembers);
  }
  return verifyNativeSpeechPayload(destination, target, descriptor);
}
