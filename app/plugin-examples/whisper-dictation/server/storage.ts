import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { MODELS, modelUrl, type ModelId } from "../shared/catalog";
import { MODEL_NOTICE } from "./model-notice";
import { publicWhisperError } from "./errors";

export interface Configuration {
  enabled: boolean;
  executable: string;
}
export interface ModelStore {
  readConfig(): Promise<Configuration>;
  saveConfig(config: Configuration): Promise<void>;
  installed(): Promise<ModelId[]>;
  modelPath(id: ModelId): Promise<string>;
  download(id: ModelId, signal: AbortSignal, progress: (bytes: number) => void): Promise<void>;
  remove(id: ModelId): Promise<void>;
}
const fail = (code: string): never => {
  throw new Error(code);
};
export async function ordinaryDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const stat = await lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) fail("WHISPER_STORAGE_DENIED");
}
async function ordinaryFile(file: string): Promise<void> {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) fail("WHISPER_STORAGE_DENIED");
}
async function discard(file: string): Promise<void> {
  try {
    await ordinaryFile(file);
    await unlink(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
export async function digestFile(file: string): Promise<string> {
  await ordinaryFile(file);
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest("hex");
}
/** Pinned anonymous model acquisition. Redirects may only reach Hugging Face's CDN. */
export async function fetchModel(
  url: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const allowed = new Set([
    "huggingface.co",
    "cdn-lfs.huggingface.co",
    "cdn-lfs-us-1.hf.co",
    "cdn-lfs-eu-1.hf.co",
    "cas-bridge.xethub.hf.co",
  ]);
  for (let count = 0; count < 6; count++) {
    const parsed = new URL(url);
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      (parsed.port && parsed.port !== "443") ||
      !allowed.has(parsed.hostname)
    )
      fail("WHISPER_DOWNLOAD_ORIGIN_DENIED");
    const response = await fetcher(parsed, {
      signal,
      redirect: "manual",
      credentials: "omit",
      headers: { Accept: "application/octet-stream" },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const next = response.headers.get("location");
      await response.body?.cancel();
      if (!next) throw new Error("WHISPER_DOWNLOAD_FAILED");
      url = new URL(next, parsed).href;
      continue;
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      fail("WHISPER_DOWNLOAD_FAILED");
    }
    return response;
  }
  return fail("WHISPER_DOWNLOAD_REDIRECT_LIMIT");
}
export function createModelStore(
  root: string,
  fetcher: typeof fetch = fetch,
  catalog: Record<ModelId, { bytes: number; sha256: string }> = MODELS,
): ModelStore {
  if (!path.isAbsolute(root)) fail("WHISPER_STORAGE_DENIED");
  const modelRoot = path.join(root, "whisper-models-v1");
  const configPath = path.join(root, "whisper-config-v1.json");
  const ready = async () => {
    await ordinaryDirectory(root);
    await ordinaryDirectory(modelRoot);
  };
  const target = (id: ModelId) => path.join(modelRoot, `ggml-${id}.bin`);
  const verify = async (id: ModelId) => {
    await ready();
    const file = target(id);
    await ordinaryFile(file);
    if (
      (await lstat(file)).size !== catalog[id].bytes ||
      (await digestFile(file)) !== catalog[id].sha256
    )
      fail("WHISPER_MODEL_INTEGRITY_FAILED");
    return file;
  };
  return {
    async readConfig() {
      await ready();
      try {
        await ordinaryFile(configPath);
        if ((await lstat(configPath)).size > 8192) fail("WHISPER_CONFIGURATION_INVALID");
        const parsed = JSON.parse(await readFile(configPath, "utf8")) as Configuration;
        if (
          typeof parsed.enabled !== "boolean" ||
          typeof parsed.executable !== "string" ||
          parsed.executable.length > 4096
        )
          fail("WHISPER_CONFIGURATION_INVALID");
        return parsed;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
          return { enabled: false, executable: "" };
        throw publicWhisperError(error, "WHISPER_CONFIGURATION_INVALID");
      }
    },
    async saveConfig(config) {
      await ready();
      const staging = `${configPath}.pending-${randomUUID()}`;
      const handle = await open(staging, "wx", 0o600);
      try {
        await handle.writeFile(JSON.stringify(config));
        await handle.close();
        await rename(staging, configPath);
      } finally {
        await handle.close().catch(() => undefined);
        await discard(staging);
      }
    },
    async installed() {
      await ready();
      const result: ModelId[] = [];
      // Presence is not admission. Include damaged files so Remove stays reachable.
      // Every transcription rechecks exact size and the full hash.
      for (const id of ["tiny", "base"] as const) {
        try {
          await ordinaryFile(target(id));
          result.push(id);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        }
      }
      return result;
    },
    modelPath: verify,
    async download(id, signal, progress) {
      await ready();
      const noticePath = path.join(modelRoot, "LICENSE.txt");
      try {
        const notice = await open(noticePath, "wx", 0o600);
        try {
          await notice.writeFile(MODEL_NOTICE);
        } finally {
          await notice.close();
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        await ordinaryFile(noticePath);
        if (
          (await lstat(noticePath)).size > 4096 ||
          (await readFile(noticePath, "utf8")) !== MODEL_NOTICE
        )
          fail("WHISPER_MODEL_NOTICE_INVALID");
      }
      const destination = target(id);
      try {
        await ordinaryFile(destination);
        await verify(id);
        progress(catalog[id].bytes);
        return;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      const staging = `${destination}.pending-${randomUUID()}`;
      const handle = await open(staging, "wx", 0o600);
      const hash = createHash("sha256");
      let received = 0;
      const request = new AbortController();
      const abort = () => request.abort();
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) request.abort();
      const deadline = setTimeout(abort, 15 * 60_000);
      deadline.unref();
      const bounded = request.signal;
      try {
        const response = await fetchModel(modelUrl(id), bounded, fetcher);
        const reader = response.body!.getReader();
        try {
          while (true) {
            if (bounded.aborted) throw new Error("WHISPER_CANCELLED");
            const part = await reader.read();
            if (part.done) break;
            received += part.value.length;
            if (received > catalog[id].bytes) fail("WHISPER_MODEL_INTEGRITY_FAILED");
            hash.update(part.value);
            await handle.writeFile(part.value);
            progress(received);
          }
          if (received !== catalog[id].bytes || hash.digest("hex") !== catalog[id].sha256)
            fail("WHISPER_MODEL_INTEGRITY_FAILED");
          if (bounded.aborted) throw new Error("WHISPER_CANCELLED");
        } finally {
          await reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
        await handle.close();
        if (bounded.aborted) throw new Error("WHISPER_CANCELLED");
        await rename(staging, destination);
      } finally {
        clearTimeout(deadline);
        signal.removeEventListener("abort", abort);
        request.abort();
        await handle.close().catch(() => undefined);
        await discard(staging);
      }
    },
    async remove(id) {
      await ready();
      await discard(target(id));
    },
  };
}
