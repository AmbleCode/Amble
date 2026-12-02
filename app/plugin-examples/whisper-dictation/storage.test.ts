import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { ReadableStream } from "node:stream/web";
import { Response } from "undici";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createModelStore, fetchModel } from "./server/storage";
import { MODELS, MODEL_REVISION, modelUrl } from "./shared/catalog";

const parent = fileURLToPath(
  new URL("../../../.tmp/fork-sharing-20261016/whisper/", import.meta.url),
);
const roots: string[] = [];
async function fixture(
  fetcher: typeof fetch,
  size = 4,
  digest = createHash("sha256").update(new Uint8Array(4)).digest("hex"),
) {
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(path.join(parent, "store-"));
  roots.push(root);
  const catalog = { tiny: { bytes: size, sha256: digest }, base: { bytes: size, sha256: digest } };
  return {
    root,
    models: path.join(root, "whisper-models-v1"),
    store: createModelStore(root, fetcher, catalog),
  };
}
afterEach(async () => {
  for (const root of roots.splice(0)) {
    expect(path.resolve(root).startsWith(path.resolve(parent) + path.sep)).toBe(true);
    await rm(root, { recursive: true, force: true });
  }
});
test("production model catalog is immutable, multilingual and binds reviewed exact size/hash/URL", () => {
  expect(MODEL_REVISION).toBe("5359861c739e955e79d9a303bcbc70fb988958b1");
  expect(MODELS.tiny).toMatchObject({
    bytes: 77_691_713,
    sha256: "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21",
  });
  expect(MODELS.base).toMatchObject({
    bytes: 147_951_465,
    sha256: "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe",
  });
  expect(modelUrl("tiny")).toBe(
    `https://huggingface.co/ggerganov/whisper.cpp/resolve/${MODEL_REVISION}/ggml-tiny.bin`,
  );
});
test("only explicit download fetches; progress, atomic activation, offline reuse, config retention and exact removal", async () => {
  const fetcher = vi.fn(async () => new Response(new Uint8Array(4))) as unknown as typeof fetch;
  const f = await fixture(fetcher);
  expect(await f.store.readConfig()).toEqual({ enabled: false, executable: "" });
  await f.store.installed();
  expect(fetcher).not.toHaveBeenCalled();
  const progress = vi.fn();
  await f.store.download("tiny", new AbortController().signal, progress);
  expect(progress).toHaveBeenLastCalledWith(4);
  expect((await readdir(f.models)).sort()).toEqual(["LICENSE.txt", "ggml-tiny.bin"]);
  expect(await readFile(path.join(f.models, "LICENSE.txt"), "utf8")).toContain(
    "Copyright (c) 2022 OpenAI",
  );
  expect(fetcher).toHaveBeenCalledWith(
    expect.any(URL),
    expect.objectContaining({ redirect: "manual", credentials: "omit" }),
  );
  expect((fetcher as ReturnType<typeof vi.fn>).mock.calls[0][0].href).toBe(modelUrl("tiny"));
  await f.store.download("tiny", new AbortController().signal, progress);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await f.store.saveConfig({ enabled: true, executable: "some local CLI" });
  expect(await f.store.readConfig()).toEqual({ enabled: true, executable: "some local CLI" });
  await writeFile(path.join(f.root, "unrelated-draft.txt"), "keep");
  await f.store.remove("tiny");
  expect(await f.store.installed()).toEqual([]);
  expect(await readFile(path.join(f.root, "unrelated-draft.txt"), "utf8")).toBe("keep");
  expect((await readdir(f.root)).some((file) => file.includes("pending"))).toBe(false);
});
test.each(["short", "oversize", "hash"] as const)(
  "%s download fails closed and removes its unique temporary file",
  async (kind) => {
    const lengths = { short: 2, oversize: 6, hash: 4 } as const;
    const data = new Uint8Array(lengths[kind]).fill(1);
    const f = await fixture(vi.fn(async () => new Response(data)) as unknown as typeof fetch);
    await expect(f.store.download("tiny", new AbortController().signal, () => {})).rejects.toThrow(
      "WHISPER_MODEL_INTEGRITY_FAILED",
    );
    expect(await readdir(f.models)).toEqual(["LICENSE.txt"]);
    expect(await f.store.installed()).toEqual([]);
  },
);
test("cancellation removes only owned staging, cancels the reader and leaves no activated model", async () => {
  const abort = new AbortController();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(2));
    },
    cancel() {
      cancelled = true;
    },
  });
  const f = await fixture(vi.fn(async () => new Response(stream)) as unknown as typeof fetch);
  await writeFile(path.join(f.root, "keep.txt"), "keep");
  await expect(f.store.download("tiny", abort.signal, () => abort.abort())).rejects.toThrow();
  expect(cancelled).toBe(true);
  expect(await readdir(f.models)).toEqual(["LICENSE.txt"]);
  expect(await readFile(path.join(f.root, "keep.txt"), "utf8")).toBe("keep");
});
test("existing corrupted model is retained but never executed or silently replaced", async () => {
  const fetcher = vi.fn(async () => new Response(new Uint8Array(4))) as unknown as typeof fetch;
  const f = await fixture(fetcher);
  await f.store.installed();
  await writeFile(path.join(f.models, "ggml-tiny.bin"), new Uint8Array(4).fill(7));
  await expect(f.store.modelPath("tiny")).rejects.toThrow("WHISPER_MODEL_INTEGRITY_FAILED");
  await expect(f.store.download("tiny", new AbortController().signal, () => {})).rejects.toThrow(
    "WHISPER_MODEL_INTEGRITY_FAILED",
  );
  expect(fetcher).not.toHaveBeenCalled();
  expect(await readFile(path.join(f.models, "ggml-tiny.bin"))).toEqual(Buffer.alloc(4, 7));
});
test("damaged-size files retain a reachable explicit Remove recovery", async () => {
  const f = await fixture(vi.fn() as unknown as typeof fetch);
  await f.store.installed();
  await writeFile(path.join(f.models, "ggml-tiny.bin"), "short damaged model");
  expect(await f.store.installed()).toEqual(["tiny"]);
  await expect(f.store.modelPath("tiny")).rejects.toThrow("WHISPER_MODEL_INTEGRITY_FAILED");
  await f.store.remove("tiny");
  expect(await f.store.installed()).toEqual([]);
});

test("configuration parse failures retain sanitized causes without exposing stored content", async () => {
  const f = await fixture(vi.fn() as unknown as typeof fetch);
  await f.store.installed();
  await writeFile(path.join(f.root, "whisper-config-v1.json"), "private-secret-token invalid JSON");
  const failure = await f.store.readConfig().catch((error: unknown) => error);
  expect(failure).toBeInstanceOf(Error);
  expect((failure as Error).message).toBe("WHISPER_CONFIGURATION_INVALID");
  expect(((failure as Error).cause as Error).message).toBe("WHISPER_CAUSE_INVALID_JSON");
  expect((failure as Error).stack).not.toContain("private-secret-token");
  expect(((failure as Error).cause as Error).cause).toBeUndefined();
});
test("redirects allow only anonymous HTTPS Hugging Face/CDN; foreign/private/credential origins deny before fetch", async () => {
  const calls: URL[] = [];
  const fetcher = vi.fn(async (input: URL) => {
    calls.push(input);
    return calls.length === 1
      ? new Response(null, {
          status: 302,
          headers: { location: "https://cas-bridge.xethub.hf.co/test" },
        })
      : new Response(new Uint8Array(4));
  }) as unknown as typeof fetch;
  const response = await fetchModel(modelUrl("tiny"), new AbortController().signal, fetcher);
  await response.body?.cancel();
  expect(calls).toHaveLength(2);
  for (const url of [
    "http://huggingface.co/x",
    "https://127.0.0.1/x",
    "https://evil.example/x",
    "https://u:p@huggingface.co/x",
    "https://huggingface.co:8080/x",
  ]) {
    const denied = vi.fn();
    await expect(fetchModel(url, new AbortController().signal, denied)).rejects.toThrow(
      "WHISPER_DOWNLOAD_ORIGIN_DENIED",
    );
    expect(denied).not.toHaveBeenCalled();
  }
  const evil = vi.fn(
    async () =>
      new Response(null, { status: 302, headers: { location: "https://evil.example/x" } }),
  ) as unknown as typeof fetch;
  await expect(fetchModel(modelUrl("tiny"), new AbortController().signal, evil)).rejects.toThrow(
    "WHISPER_DOWNLOAD_ORIGIN_DENIED",
  );
  expect(evil).toHaveBeenCalledTimes(1);
});
