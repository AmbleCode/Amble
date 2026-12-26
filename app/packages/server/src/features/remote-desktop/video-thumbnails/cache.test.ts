import { mkdir, readFile, rm, writeFile, readdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { VideoThumbnailCache, type VideoThumbnailRequest } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7uoAAAAASUVORK5CYII=",
  "base64",
);
const directories: string[] = [];
afterEach(async () => {
  for (const dir of directories.splice(0)) await removeTempDir(dir);
});
async function fixture() {
  const root = await createTempDir("amble-video-thumbnail-", { cleanup: "manual" });
  directories.push(root);
  await writeFile(join(root, "clip.mp4"), "video bytes");
  const directory = join(root, "cache");
  const extract = vi.fn(
    async (_path: string, _directory: string, _signal: AbortSignal): Promise<Buffer | null> => png,
  );
  const cache = new VideoThumbnailCache(directory, extract);
  const request: VideoThumbnailRequest = {
    root,
    relativePath: "clip.mp4",
    signal: new AbortController().signal,
    authorize: async () => true,
  };
  return { root, directory, extract, cache, request };
}

test("extracts a pinned file once and reuses disk cache across daemon restarts", async () => {
  const f = await fixture();
  f.extract.mockImplementationOnce(async (path) => {
    expect(path).not.toBe(join(f.root, "clip.mp4"));
    expect(await readFile(path, "utf8")).toBe("video bytes");
    return png;
  });
  const first = await f.cache.get(f.request);
  expect(first.uri).toBe(`data:image/png;base64,${png.toString("base64")}`);
  expect((await f.cache.get(f.request)).uri).toBe(first.uri);
  const restarted = new VideoThumbnailCache(f.directory, f.extract);
  expect((await restarted.get(f.request)).uri).toBe(first.uri);
  expect(f.extract).toHaveBeenCalledTimes(1);
  expect((await readdir(f.directory)).every((name) => name.endsWith(".png"))).toBe(true);
});

test("rewriting a video invalidates its poster without reading the full video", async () => {
  const f = await fixture();
  await f.cache.get(f.request);
  await writeFile(join(f.root, "clip.mp4"), "new video bytes, different size");
  await f.cache.get(f.request);
  expect(f.extract).toHaveBeenCalledTimes(2);
});

test("serializes misses, coalesces concurrent identical work and skips aborted queued requests", async () => {
  const f = await fixture();
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.extract.mockImplementationOnce(async () => {
    await waiting;
    return png;
  });
  const first = f.cache.get(f.request);
  await vi.waitFor(() => expect(f.extract).toHaveBeenCalledTimes(1));
  const identical = f.cache.get(f.request);
  await writeFile(join(f.root, "other.mp4"), "other video");
  const controller = new AbortController();
  const cancelled = f.cache.get({
    ...f.request,
    relativePath: "other.mp4",
    signal: controller.signal,
  });
  const denial = expect(cancelled).rejects.toThrow();
  controller.abort();
  release();
  await Promise.all([first, identical, denial]);
  expect(f.extract).toHaveBeenCalledTimes(1);
});

test("negative cache avoids repeat decoding and invalid thumbnails never reach disk", async () => {
  const f = await fixture();
  f.extract.mockResolvedValue(Buffer.alloc(150_000));
  expect((await f.cache.get(f.request)).uri).toBeNull();
  expect((await f.cache.get(f.request)).uri).toBeNull();
  expect(f.extract).toHaveBeenCalledTimes(1);
  expect(await readdir(f.directory)).toEqual([]);
});

test("denied access, traversal and nonvideo files never invoke the extractor", async () => {
  const f = await fixture();
  await expect(f.cache.get({ ...f.request, authorize: async () => false })).rejects.toThrow(
    "DOWNLOAD_DENIED",
  );
  await expect(f.cache.get({ ...f.request, relativePath: "../../outside.mp4" })).rejects.toThrow();
  await writeFile(join(f.root, "notes.txt"), "hello");
  await expect(f.cache.get({ ...f.request, relativePath: "notes.txt" })).rejects.toThrow(
    "DOWNLOAD_DENIED",
  );
  expect(f.extract).not.toHaveBeenCalled();
});

test("cache hits are authorized again and missing originals never serve stale images", async () => {
  const f = await fixture();
  await f.cache.get(f.request);
  await expect(f.cache.get({ ...f.request, authorize: async () => false })).rejects.toThrow(
    "DOWNLOAD_DENIED",
  );
  await rm(join(f.root, "clip.mp4"));
  await expect(f.cache.get(f.request)).rejects.toThrow();
  expect(f.extract).toHaveBeenCalledTimes(1);
});

test("revocation during extraction withholds bytes and leaves no poster or staging file", async () => {
  const f = await fixture();
  let allowed = true;
  f.extract.mockImplementationOnce(async () => {
    allowed = false;
    return png;
  });
  await expect(f.cache.get({ ...f.request, authorize: async () => allowed })).rejects.toThrow(
    "DOWNLOAD_DENIED",
  );
  expect(await readdir(f.directory)).toEqual([]);
});

test("source replacement cannot make the pinned native reader consume another file", async () => {
  const f = await fixture();
  f.extract.mockImplementationOnce(async (pinned) => {
    await rename(join(f.root, "clip.mp4"), join(f.root, "old.mp4"));
    await writeFile(join(f.root, "clip.mp4"), "replacement");
    expect(await readFile(pinned, "utf8")).toBe("video bytes");
    return png;
  });
  await expect(f.cache.get(f.request)).rejects.toThrow("DOWNLOAD_CHANGED");
  expect(await readdir(f.directory)).toEqual([]);
});

test("shutdown aborts the native job and removes its staging link", async () => {
  const f = await fixture();
  f.extract.mockImplementationOnce(async (_path, _out, signal) => {
    f.cache.dispose();
    signal.throwIfAborted();
    return png;
  });
  await expect(f.cache.get(f.request)).rejects.toThrow();
  expect(await readdir(f.directory)).toEqual([]);
});

test("disk cache stays within 64 bounded poster files", async () => {
  const f = await fixture();
  await mkdir(f.directory, { recursive: true });
  for (let index = 0; index < 64; index++)
    await writeFile(join(f.directory, `${index.toString(16).padStart(64, "0")}.png`), png);
  await f.cache.get(f.request);
  expect((await readdir(f.directory)).length).toBe(64);
});

test("startup retires orphaned staging links left by an interrupted daemon", async () => {
  const f = await fixture();
  const staging = join(f.directory, "pending-abcdef");
  await mkdir(staging, { recursive: true });
  await writeFile(join(staging, "video.mp4"), "orphan");
  await f.cache.get(f.request);
  expect((await readdir(f.directory)).every((name) => name.endsWith(".png"))).toBe(true);
});

test("too many queued requests are bounded while one native extraction is active", async () => {
  const f = await fixture();
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.extract.mockImplementationOnce(async () => {
    await waiting;
    return png;
  });
  const first = f.cache.get(f.request);
  await vi.waitFor(() => expect(f.extract).toHaveBeenCalledTimes(1));
  const requests = Array.from({ length: 65 }, () =>
    f.cache.get(f.request).then(
      () => "ok",
      (error: Error) => error.message,
    ),
  );
  await vi.waitFor(() => expect(f.cache["queued"]).toBe(64));
  release();
  const results = await Promise.all(requests);
  await first;
  expect(results.filter((result) => result === "DOWNLOAD_LIMIT")).toHaveLength(2);
  expect(f.extract).toHaveBeenCalledTimes(1);
});
