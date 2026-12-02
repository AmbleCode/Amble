import { expect, test, vi } from "vitest";
import { OpenCodeModelContextCache } from "./model-context.js";

test("shares an in-flight read only within the same generation and directory", async () => {
  const cache = new OpenCodeModelContextCache();
  const generation = {};
  const load = vi.fn(async () => new Map([["provider/model", 1000]]));
  const first = cache.get(generation, "/one", load);
  expect(cache.get(generation, "/one", load)).toBe(first);
  await first;
  await cache.get({}, "/one", load);
  await cache.get(generation, "/two", load);
  expect(load).toHaveBeenCalledTimes(3);
});

test("failed reads retry without substituting another directory's context", async () => {
  const cache = new OpenCodeModelContextCache();
  const generation = {};
  cache.remember(generation, "/other", new Map([["provider/model", 1000]]));
  await expect(
    cache.get(generation, "/one", async () => {
      throw new Error("unavailable");
    }),
  ).rejects.toThrow("unavailable");
  expect(await cache.get(generation, "/one", async () => new Map())).toEqual(new Map());
});

test("a successful catalog supersedes an older pending read and invalidation discards both", async () => {
  const cache = new OpenCodeModelContextCache();
  const generation = {};
  let reject!: (error: Error) => void;
  const pending = cache.get(
    generation,
    "/one",
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  cache.remember(generation, "/one", new Map([["provider/model", 2000]]));
  const rejection = expect(pending).rejects.toThrow("old read");
  reject(new Error("old read"));
  await rejection;
  expect(await cache.get(generation, "/one", async () => new Map())).toEqual(
    new Map([["provider/model", 2000]]),
  );
  cache.invalidate(generation);
  expect(await cache.get(generation, "/one", async () => new Map())).toEqual(new Map());
});

test("evicts old directory metadata without mutating retained session limits", async () => {
  const cache = new OpenCodeModelContextCache();
  const generation = {};
  const retained = await cache.get(
    generation,
    "/first",
    async () => new Map([["provider/model", 1000]]),
  );
  for (let i = 0; i < 64; i++) cache.remember(generation, `/directory-${i}`, new Map());
  const load = vi.fn(async () => new Map([["provider/model", 2000]]));
  expect(await cache.get(generation, "/first", load)).toEqual(new Map([["provider/model", 2000]]));
  expect(load).toHaveBeenCalledOnce();
  expect(retained.get("provider/model")).toBe(1000);
});
