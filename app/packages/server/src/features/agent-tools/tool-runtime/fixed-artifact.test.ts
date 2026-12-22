import { createHash } from "node:crypto";
import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import * as tar from "tar";
import { gzipSync } from "node:zlib";
import JSZip from "jszip";
import { afterEach, expect, test, vi } from "vitest";
import {
  downloadVerifiedToFile,
  extractVerifiedArchive,
  inspectFixedArtifact,
  prepareFixedArtifact,
  type FixedArtifact,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const folders: string[] = [];
async function scratch() {
  const folder = await createTempDir("amble-fixed-artifact-", { cleanup: "manual" });
  folders.push(folder);
  return folder;
}
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(folders.splice(0).map((folder) => removeTempDir(folder)));
});
function fakeFetch(bytes: Buffer, declaredLength = true) {
  const response = new Response(bytes as unknown as BodyInit, {
    headers: declaredLength ? { "content-length": String(bytes.length) } : {},
  });
  Object.defineProperty(response, "url", {
    value: "https://github.com/ollama/ollama/releases/download/test/archive",
  });
  const fetcher = vi.fn(async () => response);
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
function descriptor(
  bytes: Buffer,
  format: FixedArtifact["format"],
  executableRelativePath: string,
): FixedArtifact {
  return {
    id: "ollama",
    version: "v0.34.3",
    url: "https://github.com/ollama/ollama/releases/download/test/archive",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    sizeBytes: bytes.length,
    format,
    executableRelativePath,
    maxEntries: 20,
    maxExpandedBytes: 1024 * 1024,
  };
}

test("reviewed dot-prefixed tar entries extract only with opt-in and remain path bounded", async () => {
  const folder = await scratch();
  const source = path.join(folder, "source");
  await mkdir(source);
  await writeFile(path.join(source, "node.exe"), "fixture");
  const archivePath = path.join(folder, "prefixed.tar.gz");
  await tar.c({ gzip: true, cwd: source, file: archivePath }, ["./"]);
  const options = {
    archivePath,
    format: "tar.gz" as const,
    maxEntries: 10,
    maxExpandedBytes: 4096,
    signal: new AbortController().signal,
  };
  await expect(
    extractVerifiedArchive({ ...options, destination: path.join(folder, "denied") }),
  ).rejects.toThrow("TOOL_RUNTIME_ARCHIVE");
  const destination = path.join(folder, "accepted");
  await extractVerifiedArchive({ ...options, destination, stripLeadingDot: true });
  expect(await readFile(path.join(destination, "node.exe"), "utf8")).toBe("fixture");
});

test.each([
  { path: ".././../escaped", type: "File" as const, size: 1 },
  { path: "./C:/escaped", type: "File" as const, size: 1 },
  { path: "./link", type: "SymbolicLink" as const, size: 0, linkpath: "../../escaped" },
  { path: "./link", type: "Link" as const, size: 0, linkpath: "../../escaped" },
  { path: "./huge", type: "File" as const, size: 8192 },
])(
  "dot-prefix opt-in still rejects unsafe tar member $path/$type and removes staging",
  async (member) => {
    const folder = await scratch();
    const header = new tar.Header({ ...member, mode: 0o600 });
    header.encode();
    const archivePath = path.join(folder, "unsafe.tar.gz");
    await writeFile(
      archivePath,
      gzipSync(
        Buffer.concat([
          header.block!,
          Buffer.alloc(Math.ceil(member.size / 512) * 512),
          Buffer.alloc(1024),
        ]),
      ),
    );
    const destination = path.join(folder, "payload");
    await expect(
      extractVerifiedArchive({
        archivePath,
        destination,
        format: "tar.gz",
        stripLeadingDot: true,
        maxEntries: 10,
        maxExpandedBytes: 4096,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("TOOL_RUNTIME_ARCHIVE");
    await expect(readFile(path.join(destination, "huge"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    await expect(readFile(path.join(folder, "escaped"))).rejects.toMatchObject({ code: "ENOENT" });
  },
);

test("ZIP acquisition verifies exact bytes, publishes once, and inspects file hashes before reuse", async () => {
  const folder = await scratch();
  const zip = new JSZip();
  zip.file("ollama.exe", "fixture executable");
  const bytes = await zip.generateAsync({ type: "nodebuffer" });
  const artifact = descriptor(bytes, "zip", "ollama.exe");
  const fetcher = fakeFetch(bytes);
  const input = {
    destination: path.join(folder, "private"),
    artifact,
    signal: new AbortController().signal,
  };
  expect(await inspectFixedArtifact(input)).toEqual({ state: "missing" });
  const prepared = await prepareFixedArtifact(input);
  expect(prepared.reused).toBe(false);
  expect(await readFile(prepared.executable, "utf8")).toBe("fixture executable");
  expect((await inspectFixedArtifact(input)).state).toBe("verified");
  const reused = await prepareFixedArtifact(input);
  expect(reused.reused).toBe(true);
  expect(reused.root).toBe(prepared.root);
  await reused.discard();
  await prepared.discard();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect((await inspectFixedArtifact(input)).state).toBe("verified");
  await writeFile(prepared.executable, "tampered");
  expect(await inspectFixedArtifact(input)).toEqual({ state: "invalid" });
  await expect(prepareFixedArtifact(input)).rejects.toThrow("TOOL_RUNTIME_CORRUPT");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("streamed download permits a reviewed large limit but rejects truncated bytes and cleans staging", async () => {
  const folder = await scratch();
  const bytes = Buffer.from("small fixture");
  fakeFetch(bytes);
  await expect(
    downloadVerifiedToFile({
      url: "https://github.com/ollama/ollama/releases/download/test/archive",
      sha256: createHash("sha256").update(bytes).digest("hex"),
      destination: path.join(folder, "archive"),
      maxBytes: 1_460_962_639,
      expectedBytes: 1_460_962_639,
      signal: new AbortController().signal,
    }),
  ).rejects.toThrow("TOOL_RUNTIME_DOWNLOAD");
  await expect(readFile(path.join(folder, "archive"))).rejects.toMatchObject({ code: "ENOENT" });
});

test.each([
  { url: "http://example.test/archive" },
  { sha256: "not-a-digest" },
  { maxBytes: 0 },
  { maxBytes: Number.NaN },
  { expectedBytes: 0 },
  { expectedBytes: 1.5 },
  { expectedBytes: 17 },
])("invalid pinned download source %j is rejected before fetch or storage", async (override) => {
  const folder = await scratch();
  const fetcher = vi.fn<typeof fetch>();
  await expect(
    downloadVerifiedToFile({
      url: "https://example.test/archive",
      sha256: "a".repeat(64),
      destination: path.join(folder, "private", "archive"),
      maxBytes: 16,
      signal: new AbortController().signal,
      fetcher,
      ...override,
    }),
  ).rejects.toThrow("TOOL_RUNTIME_SOURCE");
  expect(fetcher).not.toHaveBeenCalled();
  expect(await readdir(folder)).toEqual([]);
});

test.each([
  { status: 403, url: "https://example.test/archive", length: "4", body: true },
  { status: 200, url: "http://example.test/archive", length: "4", body: true },
  { status: 200, url: "https://example.test/archive", length: "4", body: false },
  { status: 200, url: "https://example.test/archive", length: "17", body: true },
  { status: 200, url: "https://example.test/archive", length: "1.5", body: true },
  { status: 200, url: "https://example.test/archive", length: "invalid", body: true },
])("unusable download response %j never publishes or leaves staging", async (fixture) => {
  const folder = await scratch();
  const response = new Response(fixture.body ? "data" : null, {
    status: fixture.status,
    headers: { "content-length": fixture.length },
  });
  Object.defineProperty(response, "url", { value: fixture.url });
  const cancel = response.body ? vi.spyOn(response.body, "cancel") : null;
  await expect(
    downloadVerifiedToFile({
      url: "https://example.test/archive",
      sha256: "a".repeat(64),
      destination: path.join(folder, "archive"),
      maxBytes: 16,
      signal: new AbortController().signal,
      fetcher: vi.fn(async () => response),
    }),
  ).rejects.toThrow("TOOL_RUNTIME_DOWNLOAD");
  if (cancel) expect(cancel).toHaveBeenCalledOnce();
  expect(await readdir(folder)).toEqual([]);
});

test.each(["verified", "integrity", "oversized", "cancelled"] as const)(
  "streamed %s bytes retain integrity, cancellation and atomic publication",
  async (outcome) => {
    const folder = await scratch();
    const bytes = Buffer.from("fixture");
    const controller = new AbortController();
    const fetcher = fakeFetch(bytes, outcome !== "oversized");
    const destination = path.join(folder, "archive");
    const progress = vi.fn(() => {
      if (outcome === "cancelled") controller.abort();
    });
    const download = downloadVerifiedToFile({
      url: "https://example.test/archive",
      sha256:
        outcome === "integrity" ? "a".repeat(64) : createHash("sha256").update(bytes).digest("hex"),
      destination,
      maxBytes: outcome === "oversized" ? bytes.length - 1 : bytes.length,
      expectedBytes: outcome === "oversized" ? undefined : bytes.length,
      signal: controller.signal,
      onProgress: progress,
      fetcher,
    });
    if (outcome === "verified") {
      await download;
      expect(await readFile(destination)).toEqual(bytes);
      expect(progress).toHaveBeenCalledWith(bytes.length, bytes.length);
      expect(await readdir(folder)).toEqual(["archive"]);
    } else {
      const code = {
        integrity: "TOOL_RUNTIME_INTEGRITY",
        cancelled: "TOOL_RUNTIME_CANCELLED",
        oversized: "TOOL_RUNTIME_DOWNLOAD",
      }[outcome];
      await expect(download).rejects.toThrow(code);
      expect(await readdir(folder)).toEqual([]);
    }
  },
);

test("archive extraction rejects links, traversal and expanded-size overflow without leaving payload", async () => {
  const folder = await scratch();
  const zip = new JSZip();
  zip.file("ollama.exe", "1234567890");
  const archivePath = path.join(folder, "archive.zip");
  await writeFile(archivePath, await zip.generateAsync({ type: "nodebuffer" }));
  const options = {
    archivePath,
    destination: path.join(folder, "payload"),
    format: "zip" as const,
    maxEntries: 2,
    maxExpandedBytes: 2,
    signal: new AbortController().signal,
  };
  await expect(extractVerifiedArchive(options)).rejects.toThrow("TOOL_RUNTIME_ARCHIVE");
  await expect(readFile(path.join(options.destination, "ollama.exe"))).rejects.toMatchObject({
    code: "ENOENT",
  });
  const link = new JSZip();
  link.file("link", "ollama.exe", { unixPermissions: 0o120777 });
  await writeFile(archivePath, await link.generateAsync({ type: "nodebuffer", platform: "UNIX" }));
  await expect(extractVerifiedArchive({ ...options, maxExpandedBytes: 100 })).rejects.toThrow(
    "TOOL_RUNTIME_ARCHIVE",
  );
});

test("tar.gz acquisition has the same verified reuse and private root contract", async () => {
  const folder = await scratch();
  const source = path.join(folder, "source");
  await mkdir(source);
  await writeFile(path.join(source, "ollama"), "fixture mac executable");
  const archivePath = path.join(folder, "mac.tgz");
  await tar.c({ gzip: true, cwd: source, file: archivePath }, ["ollama"]);
  const bytes = await readFile(archivePath);
  fakeFetch(bytes);
  const input = {
    destination: path.join(folder, "private"),
    artifact: descriptor(bytes, "tar.gz", "ollama"),
    signal: new AbortController().signal,
  };
  const prepared = await prepareFixedArtifact(input);
  expect(await readFile(prepared.executable, "utf8")).toBe("fixture mac executable");
  expect((await inspectFixedArtifact(input)).state).toBe("verified");
});
