import { writeFile, mkdir, readFile, readdir, rm, symlink, link } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, expect, test, vi } from "vitest";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { createSemanticSearchService } from "./service.js";
import type { SemanticSearchAccess } from "./contracts.js";
import { localEmbeddingEndpoint } from "./contracts.js";
import { normalizedVector, type Embed } from "./embeddings.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
const services: ReturnType<typeof createSemanticSearchService>[] = [];
// Meaning fixture: canine vocabulary and dog vocabulary share a latent axis;
// the query has no literal overlap with the winning document.
function meaningVector(text: string) {
  if (/dog|canine|puppy|bark/i.test(text)) return normalizedVector([10, 0, 1]);
  if (/cat|feline|meow/i.test(text)) return normalizedVector([0, 10, 1]);
  return normalizedVector([0, 0, 10]);
}
const deterministic = vi.fn<Embed>(async (_config, input) => input.map(meaningVector));
async function fixture(embed: Embed = deterministic) {
  const root = await createTempDir("amble-semantic-", { cleanup: "manual" });
  roots.push(root);
  const cacheDir = await createTempDir("amble-semantic-cache-", { cleanup: "manual" });
  roots.push(cacheDir);
  await runGitCommand(["init", "--quiet"], { cwd: root });
  const access: SemanticSearchAccess = { root, projectId: "project", authorize: async () => true };
  const service = createSemanticSearchService({ cacheDir, embed });
  services.push(service);
  return { root, cacheDir, access, service };
}
async function configure(f: Awaited<ReturnType<typeof fixture>>) {
  return f.service.execute(f.access, {
    action: "configure",
    endpoint: "http://127.0.0.1:11434/v1/embeddings",
    model: "fixture",
  });
}
afterEach(async () => {
  await Promise.all(services.splice(0).map((s) => s.dispose()));
  for (const root of roots.splice(0)) {
    if (
      path.dirname(path.resolve(root)) !== path.resolve(os.tmpdir()) ||
      !path.basename(root).startsWith("amble-semantic-")
    )
      throw new Error("Unsafe fixture cleanup target");
    await removeTempDir(root);
  }
  deterministic.mockClear();
});
test("off by default; setup makes no embeddings, actual cosine ranks semantic synonyms; revisions and explicit resolve survive persistence", async () => {
  const f = await fixture();
  await writeFile(path.join(f.root, "canines.md"), "Canines bark loudly.\nA puppy needs walks.");
  await writeFile(path.join(f.root, "cats.md"), "Felines meow quietly.");
  expect(await f.service.execute(f.access, { action: "status" })).toMatchObject({
    enabled: false,
    chunks: 0,
    status: "disabled",
  });
  await configure(f);
  expect(deterministic).not.toHaveBeenCalled();
  expect(await f.service.execute(f.access, { action: "search", query: "dog" })).toMatchObject({
    enabled: false,
    code: "SEMANTIC_SEARCH_DISABLED",
  });
  expect(deterministic).not.toHaveBeenCalled();
  expect(await f.service.execute(f.access, { action: "index" })).toMatchObject({
    enabled: true,
    indexedFiles: 2,
    chunks: 2,
    status: "ready",
  });
  const result = await f.service.execute(f.access, { action: "search", query: "dog" });
  expect(result.results?.map((r) => r.path)).toEqual(["canines.md", "cats.md"]);
  expect(result.results![0]).toMatchObject({
    line: 1,
    endLine: 2,
    text: "Canines bark loudly.\nA puppy needs walks.",
  });
  expect(result.results![0]!.score).toBeCloseTo(1);
  const { path: file, revision, line, endLine } = result.results![0]!;
  expect(revision).toBeTruthy();
  const resolved = await f.service.execute(f.access, {
    action: "resolve",
    results: [{ path: file, revision, line, endLine }],
  });
  expect(resolved.results![0]!.text).toBe(result.results![0]!.text);
  const files = await readdir(f.cacheDir);
  const stored = await readFile(path.join(f.cacheDir, files[0]!), "utf8");
  expect(stored).not.toContain("Canines bark");
  expect(stored).not.toContain('"dog"');
  const restored = createSemanticSearchService({ cacheDir: f.cacheDir, embed: deterministic });
  services.push(restored);
  expect(await restored.execute(f.access, { action: "status" })).toMatchObject({
    enabled: true,
    chunks: 2,
  });
  const calls = deterministic.mock.calls.length;
  await restored.execute(f.access, { action: "index" });
  expect(deterministic).toHaveBeenCalledTimes(calls); // incremental unchanged-file reuse
  await restored.execute(f.access, { action: "disable" });
  expect(await restored.execute(f.access, { action: "status" })).toMatchObject({
    enabled: false,
    chunks: 0,
  });
});
test("private/generated/gitignored, traversal and linked outside/private paths never enter embeddings or resolve", async () => {
  const f = await fixture();
  await writeFile(path.join(f.root, ".gitignore"), "ignored/\n");
  await writeFile(path.join(f.root, "good.md"), "canine");
  for (const dir of [
    "credentials",
    "node_modules",
    "dist",
    "output",
    ".private",
    "private",
    "__generated__",
    "ignored",
  ]) {
    await mkdir(path.join(f.root, dir));
    await writeFile(path.join(f.root, dir, "hidden.md"), `must-not-embed-${dir}`);
  }
  const outside = await fixture();
  await writeFile(path.join(outside.root, "outside.md"), "must-not-embed-outside");
  await link(path.join(outside.root, "outside.md"), path.join(f.root, "linked.md"));
  await writeFile(path.join(f.root, "oversized.md"), "must-not-embed-oversized".repeat(4000));
  await symlink(outside.root, path.join(f.root, "escape"), "junction");
  await symlink(path.join(f.root, "credentials"), path.join(f.root, "alias"), "junction");
  await configure(f);
  expect(await f.service.execute(f.access, { action: "index" })).toMatchObject({ indexedFiles: 1 });
  expect(JSON.stringify(deterministic.mock.calls)).not.toContain("must-not-embed");
  for (const file of [
    "../../outside.md",
    "C:/outside.md",
    "escape/outside.md",
    "alias/hidden.md",
    "credentials/hidden.md",
  ]) {
    const result = await f.service.execute(f.access, {
      action: "resolve",
      results: [{ path: file, revision: "x", line: 1, endLine: 1 }],
    });
    expect(result).toMatchObject({ code: "SEMANTIC_SEARCH_SOURCE_CHANGED" });
    expect(result.results).toBeUndefined();
  }
});
test("fresh authorization before embeddings and before egress suppresses revoked output", async () => {
  let permitted = true;
  const embed: Embed = async (config, input, signal) => {
    const vectors = await deterministic(config, input, signal);
    permitted = false;
    return vectors;
  };
  const f = await fixture();
  await writeFile(path.join(f.root, "good.md"), "canine");
  f.access.authorize = async () => permitted;
  await configure(f);
  await f.service.execute(f.access, { action: "index" });
  const revoked = createSemanticSearchService({ cacheDir: f.cacheDir, embed });
  services.push(revoked);
  await expect(revoked.execute(f.access, { action: "search", query: "dog" })).rejects.toThrow(
    "SEMANTIC_SEARCH_DENIED",
  );
  expect(
    await f.service.execute({ ...f.access, authorize: async () => true }, { action: "disable" }),
  ).toMatchObject({ enabled: false });
});
test("edited/deleted/newly ignored sources invalidate retrieval and selected result references", async () => {
  const f = await fixture();
  await writeFile(path.join(f.root, "good.md"), "canine");
  await configure(f);
  await f.service.execute(f.access, { action: "index" });
  const first = await f.service.execute(f.access, { action: "search", query: "dog" });
  const { path: file, revision, line, endLine } = first.results![0]!;
  await writeFile(path.join(f.root, "good.md"), "changed cat");
  const changed = await f.service.execute(f.access, { action: "search", query: "dog" });
  expect(changed.results).toEqual([]);
  expect(
    await f.service.execute(f.access, {
      action: "resolve",
      results: [{ path: file, revision, line, endLine }],
    }),
  ).toMatchObject({ code: "SEMANTIC_SEARCH_SOURCE_CHANGED" });
  await f.service.execute(f.access, { action: "index" });
  await writeFile(path.join(f.root, ".gitignore"), "good.md\n");
  expect((await f.service.execute(f.access, { action: "search", query: "dog" })).results).toEqual(
    [],
  );
  await rm(path.join(f.root, "good.md"));
  expect((await f.service.execute(f.access, { action: "search", query: "dog" })).results).toEqual(
    [],
  );
});
test("a restricted caller's source grants filter its response without deleting the owner's index", async () => {
  const f = await fixture();
  await writeFile(path.join(f.root, "good.md"), "canine");
  await configure(f);
  await f.service.execute(f.access, { action: "index" });
  expect(
    (
      await f.service.execute(
        { ...f.access, authorizePath: async () => false },
        { action: "search", query: "dog" },
      )
    ).results,
  ).toEqual([]);
  expect(
    (await f.service.execute(f.access, { action: "search", query: "dog" })).results?.[0]?.path,
  ).toBe("good.md");
  await expect(
    f.service.execute(null, { action: "index", invalid: "must authorize first" }),
  ).rejects.toThrow("SEMANTIC_SEARCH_DENIED");
});
test("provider failure is explicit and a late cancelled embedding cannot re-enable or publish an index", async () => {
  const failure = await fixture(async () => {
    throw new Error("host-private-provider-details");
  });
  await writeFile(path.join(failure.root, "good.md"), "canine");
  await configure(failure);
  expect(await failure.service.execute(failure.access, { action: "index" })).toMatchObject({
    status: "error",
    code: "SEMANTIC_SEARCH_UNAVAILABLE",
  });
  let reply!: (value: number[][]) => void;
  let started!: () => void;
  const entered = new Promise<void>((done) => {
    started = done;
  });
  const f = await fixture(async () => {
    started();
    return new Promise((done) => {
      reply = done;
    });
  });
  await writeFile(path.join(f.root, "good.md"), "canine");
  await configure(f);
  const indexing = f.service.execute(f.access, { action: "index" });
  const rejected = expect(indexing).rejects.toThrow("SEMANTIC_SEARCH_CANCELLED");
  await entered;
  await f.service.execute(f.access, { action: "disable" });
  reply([[1, 0, 0]]);
  await rejected;
  expect(await f.service.execute(f.access, { action: "status" })).toMatchObject({
    enabled: false,
    chunks: 0,
  });
});
test("nonlocal/credentialed/redirect-shaped endpoints and malformed embeddings deny", async () => {
  for (const endpoint of [
    "https://example.com/v1/embeddings",
    "http://192.168.1.2/v1/embeddings",
    "http://127.0.0.1:11434/private",
    "http://user:password@127.0.0.1/v1/embeddings",
    "http://127.0.0.1/v1?secret=x",
  ])
    expect(() => localEmbeddingEndpoint(endpoint)).toThrow("SEMANTIC_SEARCH_ENDPOINT_INVALID");
  expect(localEmbeddingEndpoint("http://localhost:11434/v1")).toBe(
    "http://127.0.0.1:11434/v1/embeddings",
  );
  for (const vector of [[0, 0], [1, NaN], [Infinity, 1], [1]])
    expect(() => normalizedVector(vector)).toThrow("SEMANTIC_SEARCH_EMBEDDING_INVALID");
});
test("index resource ceiling returns partial coverage and bounded embedding batches", async () => {
  const f = await fixture();
  await writeFile(path.join(f.root, "long.md"), "dog\n".repeat(16000));
  await configure(f);
  expect(await f.service.execute(f.access, { action: "index" })).toMatchObject({
    status: "partial",
    indexedFiles: 1,
    chunks: 256,
    limited: true,
  });
  expect(deterministic.mock.calls.length).toBe(32);
  for (const [, input] of deterministic.mock.calls) {
    expect(input.length).toBeLessThanOrEqual(8);
    expect(input.every((text) => text.length <= 3000)).toBe(true);
  }
});
test("saving setup fences an older indexing request still awaiting initial authority", async () => {
  const f = await fixture();
  await writeFile(path.join(f.root, "good.md"), "canine");
  await configure(f);
  let allow!: () => void;
  let entered!: () => void;
  const waiting = new Promise<void>((done) => {
    entered = done;
  });
  let first = true;
  const indexing = f.service.execute(
    {
      ...f.access,
      authorize: async () => {
        if (first) {
          first = false;
          entered();
          await new Promise<void>((done) => {
            allow = done;
          });
        }
        return true;
      },
    },
    { action: "index" },
  );
  const rejected = expect(indexing).rejects.toThrow("SEMANTIC_SEARCH_CANCELLED");
  await waiting;
  await f.service.execute(f.access, {
    action: "configure",
    endpoint: "http://127.0.0.1:8080/v1/embeddings",
    model: "new-local-model",
  });
  allow();
  await rejected;
  expect(deterministic).not.toHaveBeenCalled();
  expect(await f.service.execute(f.access, { action: "status" })).toMatchObject({
    status: "disabled",
    enabled: false,
    model: "new-local-model",
  });
});
test("a provider changing vector dimensions cannot publish a ready mixed-model index", async () => {
  let call = 0;
  const f = await fixture(async (_config, input) => {
    call++;
    return input.map(() => (call === 1 ? [1, 0] : [1, 0, 0]));
  });
  await writeFile(path.join(f.root, "a.md"), "canine");
  await writeFile(path.join(f.root, "b.md"), "feline");
  await configure(f);
  expect(await f.service.execute(f.access, { action: "index" })).toMatchObject({
    status: "error",
    enabled: false,
    code: "SEMANTIC_SEARCH_MODEL_CHANGED",
    chunks: 0,
  });
});

test("hybrid prioritizes exact code and paths, exact queries never embed, explicit reindex reuses only unchanged vectors", async () => {
  const embed = vi.fn<Embed>(async (_config, input) =>
    input.map((text) => (/revokeAccess/.test(text) && /function/.test(text) ? [0, 1] : [1, 0])),
  );
  const f = await fixture(embed);
  await mkdir(path.join(f.root, "src"));
  await writeFile(
    path.join(f.root, "src/access.ts"),
    "export function revokeAccess() {\n  return false;\n}",
  );
  await writeFile(path.join(f.root, "src/dogs.md"), "canines bark loudly");
  await configure(f);
  await f.service.execute(f.access, { action: "index" });
  expect(embed).toHaveBeenCalledTimes(2);
  await f.service.execute(f.access, { action: "index" });
  expect(embed).toHaveBeenCalledTimes(2);
  const result = await f.service.execute(f.access, {
    action: "search",
    query: "revokeAccess",
    mode: "hybrid",
  });
  expect(result.retrieval).toEqual({
    mode: "hybrid",
    strategy: "function-aware-lines",
    lexical: true,
    semantic: true,
  });
  expect(result.results?.[0]).toMatchObject({
    path: "src/access.ts",
    line: 1,
    endLine: 3,
    match: "exact",
    text: "export function revokeAccess() {\n  return false;\n}",
  });
  const calls = embed.mock.calls.length;
  const exact = await f.service.execute(f.access, {
    action: "search",
    query: "src/access.ts",
    mode: "exact",
  });
  expect(exact.results?.map((item) => item.path)).toEqual(["src/access.ts"]);
  expect(exact.retrieval).toMatchObject({ semantic: false, lexical: true, mode: "exact" });
  expect(embed).toHaveBeenCalledTimes(calls);
  await writeFile(
    path.join(f.root, "src/access.ts"),
    "export function revokeAccess() {\n  return true;\n}",
  );
  expect(
    (await f.service.execute(f.access, { action: "search", query: "revokeAccess", mode: "exact" }))
      .results,
  ).toEqual([]);
  await f.service.execute(f.access, { action: "index" });
  expect(embed).toHaveBeenCalledTimes(calls + 1);
  expect(embed.mock.calls.at(-1)?.[1]).toEqual([
    "export function revokeAccess() {\n  return true;\n}",
  ]);
  const legacy = await f.service.execute(f.access, { action: "search", query: "dog" });
  expect(legacy).not.toHaveProperty("retrieval");
  expect(legacy.results?.[0]).not.toHaveProperty("match");
  const semantic = await f.service.execute(f.access, {
    action: "search",
    query: "dog",
    mode: "semantic",
  });
  expect(semantic.results?.[0]?.match).toBe("semantic");
});

test("hybrid provider failure returns no lexical fallback; exact respects exclusions, revision and revocation", async () => {
  let unavailable = false;
  const f = await fixture(async (_config, input) => {
    if (unavailable) throw new Error("private endpoint error");
    return input.map(() => [1, 0]);
  });
  await writeFile(path.join(f.root, "access.md"), "revokeAccess permission");
  await mkdir(path.join(f.root, "private"));
  await writeFile(path.join(f.root, "private/access.md"), "revokeAccess private-marker");
  await configure(f);
  await f.service.execute(f.access, { action: "index" });
  unavailable = true;
  const failed = await f.service.execute(f.access, {
    action: "search",
    query: "revokeAccess",
    mode: "hybrid",
  });
  expect(failed).toMatchObject({ status: "error", code: "SEMANTIC_SEARCH_UNAVAILABLE" });
  expect(failed.results).toBeUndefined();
  expect(failed.retrieval).toBeUndefined();
  const exact = await f.service.execute(f.access, {
    action: "search",
    query: "revokeAccess",
    mode: "exact",
  });
  expect(exact.results?.map((item) => item.path)).toEqual(["access.md"]);
  expect(JSON.stringify(exact)).not.toContain("private-marker");
  expect(
    (
      await f.service.execute(
        { ...f.access, authorizePath: async () => false },
        { action: "search", query: "revokeAccess", mode: "exact" },
      )
    ).results,
  ).toEqual([]);
  await writeFile(path.join(f.root, ".gitignore"), "access.md\n");
  expect(
    (await f.service.execute(f.access, { action: "search", query: "revokeAccess", mode: "hybrid" }))
      .results,
  ).toBeUndefined();
  expect(
    (await f.service.execute(f.access, { action: "search", query: "revokeAccess", mode: "exact" }))
      .results,
  ).toEqual([]);
  await expect(f.service.assertResponseCurrent(f.access, exact)).rejects.toThrow(
    "SEMANTIC_SEARCH_SOURCE_CHANGED",
  );
  await expect(
    f.service.execute(
      { ...f.access, authorize: async () => false },
      { action: "search", query: "revokeAccess", mode: "exact" },
    ),
  ).rejects.toThrow("SEMANTIC_SEARCH_DENIED");
});

test("cancelled hybrid query refuses a late embedding reply and cannot change the enabled index", async () => {
  let defer = false;
  let reply!: (vectors: number[][]) => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const f = await fixture(async (_config, input) => {
    if (!defer) return input.map(() => [1, 0]);
    entered();
    return new Promise((resolve) => {
      reply = resolve;
    });
  });
  await writeFile(path.join(f.root, "access.md"), "revokeAccess permission");
  await configure(f);
  await f.service.execute(f.access, { action: "index" });
  defer = true;
  const cancellation = new AbortController();
  const pending = f.service.execute(
    f.access,
    { action: "search", query: "revokeAccess", mode: "hybrid" },
    cancellation.signal,
  );
  const rejected = expect(pending).rejects.toThrow("SEMANTIC_SEARCH_CANCELLED");
  await started;
  cancellation.abort();
  reply([[1, 0]]);
  await rejected;
  expect(await f.service.execute(f.access, { action: "status" })).toMatchObject({
    status: "ready",
    enabled: true,
    indexedFiles: 1,
  });
});

test("final transport validation rejects queued source edits, new ignores, lost path grants and cancellation without embedding", async () => {
  const f = await fixture();
  await writeFile(path.join(f.root, "good.md"), "canine");
  await configure(f);
  await f.service.execute(f.access, { action: "index" });
  const result = await f.service.execute(f.access, { action: "search", query: "dog" });
  const calls = deterministic.mock.calls.length;
  await expect(f.service.assertResponseCurrent(f.access, result)).resolves.toBeUndefined();
  await writeFile(path.join(f.root, "good.md"), "changed feline content");
  await expect(f.service.assertResponseCurrent(f.access, result)).rejects.toThrow(
    "SEMANTIC_SEARCH_SOURCE_CHANGED",
  );
  await f.service.execute(f.access, { action: "index" });
  const current = await f.service.execute(f.access, { action: "search", query: "dog" });
  const currentCalls = deterministic.mock.calls.length;
  await writeFile(path.join(f.root, ".gitignore"), "good.md\n");
  await expect(f.service.assertResponseCurrent(f.access, current)).rejects.toThrow(
    "SEMANTIC_SEARCH_SOURCE_CHANGED",
  );
  await rm(path.join(f.root, ".gitignore"));
  await expect(
    f.service.assertResponseCurrent({ ...f.access, authorizePath: async () => false }, current),
  ).rejects.toThrow("SEMANTIC_SEARCH_DENIED");
  let retained = true,
    pathChecks = 0;
  await expect(
    f.service.assertResponseCurrent(
      {
        ...f.access,
        authorize: async () => retained,
        authorizePath: async () => {
          if (++pathChecks === 2)
            queueMicrotask(() => {
              retained = false;
            });
          return true;
        },
      },
      current,
    ),
  ).rejects.toThrow("SEMANTIC_SEARCH_DENIED");
  const cancellation = new AbortController();
  cancellation.abort();
  await expect(
    f.service.assertResponseCurrent(f.access, current, cancellation.signal),
  ).rejects.toThrow("SEMANTIC_SEARCH_CANCELLED");
  expect(deterministic.mock.calls.length).toBe(currentCalls);
  expect(currentCalls).toBeGreaterThan(calls);
  await f.service.dispose();
  await expect(f.service.assertResponseCurrent(f.access, current)).rejects.toThrow(
    "SEMANTIC_SEARCH_UNAVAILABLE",
  );
});
