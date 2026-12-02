import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { SemanticSearchInput as SearchInput } from "@getpaseo/protocol/semantic-search";
import {
  SemanticSearchInput,
  SemanticSearchError,
  localEmbeddingEndpoint,
  type SemanticSearchAccess,
  type SemanticSearchResponse,
  type SemanticPassage,
} from "./contracts.js";
import { embedLocal, normalizedVector, type Embed } from "./embeddings.js";
import {
  allowedSemanticPath,
  assertResponseSourcesCurrent,
  authorize,
  cacheIdentity,
  collectSources,
} from "./source.js";
import { buildProjectIndex, retrieveProjectPassages } from "./operations.js";
import {
  assertDimensions,
  emptyData,
  MAX_CACHE_BYTES,
  MAX_CHUNKS,
  response,
  StoredIndex,
  type State,
} from "./state.js";

type MutationRequest = Extract<SearchInput, { action: "configure" | "disable" | "cancel" }>;
type WorkRequest = Extract<SearchInput, { action: "index" | "search" | "resolve" }>;
function isMutation(request: SearchInput): request is MutationRequest {
  return ["configure", "disable", "cancel"].includes(request.action);
}

/** No watchers or startup work; one bounded operation per checkout, two per host. */
export function createSemanticSearchService(options: { cacheDir: string; embed?: Embed }) {
  const states = new Map<string, Promise<State>>();
  const controllers = new Set<AbortController>();
  const pendingOperations = new Set<Promise<void>>();
  const embedding = options.embed ?? embedLocal;
  let disposed = false;
  let active = 0;
  let sequence = 0;
  const filename = (key: string) =>
    path.join(options.cacheDir, `${createHash("sha256").update(key).digest("hex")}.json`);
  const load = async (key: string): Promise<State> => {
    let data = emptyData();
    let code: string | undefined;
    try {
      const handle = await fs.open(filename(key), "r");
      try {
        const stat = await handle.stat();
        const leaf = await fs.lstat(filename(key));
        if (
          leaf.isSymbolicLink() ||
          !stat.isFile() ||
          stat.nlink !== 1 ||
          stat.size > MAX_CACHE_BYTES
        )
          throw new Error();
        const bytes = Buffer.alloc(stat.size + 1);
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        if (bytesRead !== stat.size) throw new Error();
        data = StoredIndex.parse(JSON.parse(bytes.subarray(0, bytesRead).toString("utf8")));
        data.endpoint = localEmbeddingEndpoint(data.endpoint);
        if (
          data.files.reduce((count, file) => count + file.chunks.length, 0) > MAX_CHUNKS ||
          data.files.some(
            (file) =>
              !allowedSemanticPath(file.path) ||
              file.chunks.some((chunk) => chunk.endLine < chunk.line),
          )
        )
          throw new Error();
        data.files.forEach((file) =>
          file.chunks.forEach((chunk) => {
            chunk.vector = normalizedVector(chunk.vector);
          }),
        );
        assertDimensions(data.files);
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        code = "SEMANTIC_SEARCH_CACHE_UNAVAILABLE";
      data = emptyData();
    }
    return { data, code, writes: Promise.resolve(), used: Date.now(), fence: 0 };
  };
  const writeCache = async (key: string, bytes: string): Promise<void> => {
    await fs.mkdir(options.cacheDir, { recursive: true, mode: 0o700 });
    const temporary = `${filename(key)}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, bytes, { flag: "wx", mode: 0o600 });
      // Rename replaces the leaf, never follows an existing cache-file link.
      await fs.rename(temporary, filename(key));
    } finally {
      await fs.unlink(temporary).catch(() => undefined);
    }
  };
  const save = async (key: string, state: State) => {
    const bytes = JSON.stringify(state.data);
    if (Buffer.byteLength(bytes) > MAX_CACHE_BYTES)
      throw new SemanticSearchError("SEMANTIC_SEARCH_CACHE_LIMIT");
    const write = state.writes.catch(() => undefined).then(() => writeCache(key, bytes));
    state.writes = write;
    await write;
  };
  const get = async (key: string) => {
    if (!states.has(key)) {
      if (states.size >= 4) {
        for (const [oldKey, pending] of states) {
          const state = await pending;
          if (!state.controller) {
            await state.writes.catch(() => undefined);
            states.delete(oldKey);
            break;
          }
        }
        if (states.size >= 4) throw new SemanticSearchError("SEMANTIC_SEARCH_BUSY");
      }
      // Another checkout may have arrived while eviction awaited a write.
      if (states.size >= 4 && !states.has(key))
        throw new SemanticSearchError("SEMANTIC_SEARCH_BUSY");
      states.set(key, load(key));
    }
    const state = await states.get(key)!;
    state.used = Date.now();
    return state;
  };
  const mutate = async (
    access: SemanticSearchAccess,
    request: MutationRequest,
    state: State,
    key: string,
    invocation: number,
    signal?: AbortSignal,
  ) => {
    // Also fence requests still awaiting initial authorization/cache reads.
    state.fence = invocation;
    state.controller?.abort();
    state.controller = undefined;
    if (request.action === "configure") {
      const endpoint = localEmbeddingEndpoint(request.endpoint);
      if (!request.model.trim()) throw new SemanticSearchError("SEMANTIC_SEARCH_INVALID");
      state.data = { ...emptyData(), endpoint, model: request.model.trim() };
      state.code = undefined;
    } else if (request.action === "disable") {
      state.data = { ...state.data, enabled: false, files: [], skipped: 0, limited: false };
      state.code = undefined;
    }
    await save(key, state);
    await authorize(access, signal);
    return response(state);
  };
  const runOperation = async (
    access: SemanticSearchAccess,
    request: WorkRequest,
    state: State,
    key: string,
    externalSignal?: AbortSignal,
  ): Promise<SemanticSearchResponse> => {
    const controller = new AbortController();
    controllers.add(controller);
    state.controller = controller;
    const signal = AbortSignal.any([
      controller.signal,
      externalSignal ?? new AbortController().signal,
      AbortSignal.timeout(request.action === "index" ? 120_000 : 25_000),
    ]);
    const previous = state.data;
    active++;
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    pendingOperations.add(finished);
    try {
      const allowed = await collectSources(access, signal);
      const context = { access, previous, allowed, signal, embedding };
      let outputState = state;
      let results: SemanticPassage[] | undefined;
      let retrieval: SemanticSearchResponse["retrieval"];
      if (request.action === "index") {
        const data = await buildProjectIndex(context);
        // Extraction adds an async continuation: recheck cancellation before commit.
        await authorize(access, signal);
        state.data = data;
        state.code = data.files.length ? undefined : "SEMANTIC_SEARCH_NO_SOURCES";
        await save(key, state);
      } else {
        const retrieved = await retrieveProjectPassages(context, request);
        outputState = { ...state, data: retrieved.data, code: retrieved.code };
        results = retrieved.results;
        retrieval = retrieved.retrieval;
      }
      await authorize(access, signal);
      state.controller = undefined;
      return {
        ...response({ ...outputState, controller: undefined }),
        ...(results ? { results } : {}),
        ...(retrieval ? { retrieval } : {}),
      };
    } catch (error) {
      if (state.controller === controller) state.controller = undefined;
      await authorize(access, signal);
      const code =
        error instanceof SemanticSearchError ? error.code : "SEMANTIC_SEARCH_UNAVAILABLE";
      if (request.action === "index") state.code = code;
      return { ...response(state), status: "error", code };
    } finally {
      if (state.controller === controller) state.controller = undefined;
      controllers.delete(controller);
      pendingOperations.delete(finished);
      finish();
      active--;
    }
  };
  return {
    async assertResponseCurrent(
      access: SemanticSearchAccess | null,
      result: SemanticSearchResponse,
      externalSignal?: AbortSignal,
    ): Promise<void> {
      await authorize(access, externalSignal);
      if (disposed) throw new SemanticSearchError("SEMANTIC_SEARCH_UNAVAILABLE");
      if ((result.results?.length ?? 0) > 30)
        throw new SemanticSearchError("SEMANTIC_SEARCH_INVALID");
      if (!result.results?.length) return;
      if (active >= 2) throw new SemanticSearchError("SEMANTIC_SEARCH_BUSY");
      const controller = new AbortController();
      const signal = AbortSignal.any([
        controller.signal,
        externalSignal ?? new AbortController().signal,
        AbortSignal.timeout(25_000),
      ]);
      controllers.add(controller);
      active++;
      let finish!: () => void;
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      pendingOperations.add(finished);
      try {
        await assertResponseSourcesCurrent(access!, result, signal);
        // Keep the originally retained native-session/principal fence last,
        // after queued policy, inventory and filesystem authorization awaits.
        await authorize(access, signal);
        if (disposed) throw new SemanticSearchError("SEMANTIC_SEARCH_UNAVAILABLE");
      } finally {
        controllers.delete(controller);
        pendingOperations.delete(finished);
        finish();
        active--;
      }
    },
    async execute(
      access: SemanticSearchAccess | null,
      input: unknown,
      externalSignal?: AbortSignal,
    ): Promise<SemanticSearchResponse> {
      const invocation = ++sequence;
      await authorize(access, externalSignal);
      if (disposed) throw new SemanticSearchError("SEMANTIC_SEARCH_UNAVAILABLE");
      const parsed = SemanticSearchInput.safeParse(input);
      if (!parsed.success) throw new SemanticSearchError("SEMANTIC_SEARCH_INVALID");
      const request = parsed.data;
      const key = cacheIdentity(access!);
      const state = await get(key);
      await authorize(access, externalSignal);
      if (disposed) throw new SemanticSearchError("SEMANTIC_SEARCH_UNAVAILABLE");
      if (request.action === "status") return response(state);
      if (invocation < state.fence) throw new SemanticSearchError("SEMANTIC_SEARCH_CANCELLED");
      if (isMutation(request))
        return mutate(access!, request, state, key, invocation, externalSignal);
      if (state.controller || active >= 2) throw new SemanticSearchError("SEMANTIC_SEARCH_BUSY");
      if (!state.data.model)
        return {
          ...response(state),
          status: "unavailable",
          code: "SEMANTIC_SEARCH_SETUP_REQUIRED",
        };
      if (request.action !== "index" && !state.data.enabled)
        return { ...response(state), status: "disabled", code: "SEMANTIC_SEARCH_DISABLED" };
      return runOperation(access!, request, state, key, externalSignal);
    },
    async dispose() {
      disposed = true;
      controllers.forEach((controller) => controller.abort());
      await Promise.all(pendingOperations);
      await Promise.all(
        [...states.values()].map(async (pending) => (await pending).writes.catch(() => undefined)),
      );
      states.clear();
    },
  };
}
export type SemanticSearchService = ReturnType<typeof createSemanticSearchService>;
