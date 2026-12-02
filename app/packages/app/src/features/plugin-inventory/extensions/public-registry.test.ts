import { afterEach, expect, test, vi } from "vitest";
import { createRegistryClient, PUBLIC_REGISTRY_URL } from "./public-registry";
import { fixtureRegistry } from "./fixtures.test-support";

function response(value: unknown = fixtureRegistry(), type = "text/plain"): Response {
  return new Response(JSON.stringify(value), { headers: { "content-type": type } });
}

afterEach(() => vi.useRealTimers());

test("loads the public raw feed anonymously with bounded request options", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(response({ schemaVersion: 1, revision: 1, extensions: [] }));
  const client = createRegistryClient(fetcher);
  await client.refresh();
  expect(fetcher).toHaveBeenCalledWith(
    PUBLIC_REGISTRY_URL,
    expect.objectContaining({
      method: "GET",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    }),
  );
  expect(client.getSnapshot()).toMatchObject({
    code: null,
    refreshing: false,
    catalog: { revision: 1, extensions: [] },
  });
  client.close();
});

test.each(["application/json", "text/plain; charset=utf-8"])(
  "accepts the supported MIME %s",
  async (type) => {
    const client = createRegistryClient(async () => response(fixtureRegistry(), type));
    await client.refresh();
    expect(client.getSnapshot().code).toBeNull();
    client.close();
  },
);

test.each([
  () => new Response("{}", { status: 403 }),
  () => response(fixtureRegistry(), "text/html"),
  () => {
    const value = response();
    Object.defineProperty(value, "redirected", { value: true });
    return value;
  },
  () => {
    const value = response();
    Object.defineProperty(value, "url", { value: "https://evil.test/registry" });
    return value;
  },
  () => {
    const value = response();
    value.headers.set("content-length", "262145");
    return value;
  },
  () => {
    const value = response();
    value.headers.set("content-length", "bad");
    return value;
  },
  () => new Response(null, { headers: { "content-type": "application/json" } }),
])("rejects unsuccessful, redirected, untrusted or unbounded responses", async (build) => {
  let signal: AbortSignal | null | undefined;
  const client = createRegistryClient(async (_url, init) => {
    signal = init.signal;
    return build();
  });
  await client.refresh();
  expect(signal?.aborted).toBe(true);
  expect(client.getSnapshot()).toMatchObject({
    code: "MARKETPLACE_CATALOG_UNAVAILABLE",
    catalog: null,
  });
  client.close();
});

test("cancels a streaming body at the byte limit even without content-length", async () => {
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(256 * 1024 + 1));
    },
    cancel,
  });
  let signal: AbortSignal | null | undefined;
  const client = createRegistryClient(async (_url, init) => {
    signal = init.signal;
    return new Response(stream, { headers: { "content-type": "text/plain" } });
  });
  await client.refresh();
  expect(signal?.aborted).toBe(true);
  expect(cancel).toHaveBeenCalled();
  expect(client.getSnapshot().code).toBe("MARKETPLACE_CATALOG_UNAVAILABLE");
  client.close();
});

test("rejects invalid UTF-8 and invalid registry shapes without exposing contents", async () => {
  for (const body of [
    new Uint8Array([0xc3, 0x28]),
    "private token not JSON",
    JSON.stringify({ command: "private token" }),
  ]) {
    let signal: AbortSignal | null | undefined;
    const client = createRegistryClient(async (_url, init) => {
      signal = init.signal;
      return new Response(body, { headers: { "content-type": "text/plain" } });
    });
    await client.refresh();
    expect(signal?.aborted).toBe(true);
    expect(client.getSnapshot().code).toBe("MARKETPLACE_CATALOG_INVALID");
    expect(JSON.stringify(client.getSnapshot())).not.toContain("private token");
    client.close();
  }
});

test("retains last-good metadata through errors, rejects rollback and retries", async () => {
  let clock = 0;
  const altered = fixtureRegistry(2);
  altered.extensions[0].name = "Changed without revision";
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(response(fixtureRegistry(2)))
    .mockRejectedValueOnce(new Error("https://private.example?token=secret"))
    .mockResolvedValueOnce(response(fixtureRegistry(1)))
    .mockResolvedValueOnce(response(altered))
    .mockResolvedValueOnce(response(fixtureRegistry(3)));
  const client = createRegistryClient(fetcher, () => clock);
  await client.refresh();
  clock += 30_000;
  await client.refresh();
  expect(client.getSnapshot()).toMatchObject({
    code: "MARKETPLACE_CATALOG_UNAVAILABLE",
    catalog: fixtureRegistry(2),
  });
  for (let i = 0; i < 2; i++) {
    await client.refresh();
    expect(client.getSnapshot()).toMatchObject({
      code: "MARKETPLACE_CATALOG_INVALID",
      catalog: fixtureRegistry(2),
    });
  }
  await client.refresh();
  expect(client.getSnapshot()).toMatchObject({ code: null, catalog: fixtureRegistry(3) });
  client.close();
});

test("deduplicates inflight work and caches successful refreshes for 30 seconds", async () => {
  let resolve!: (value: Response) => void;
  const fetcher = vi.fn(
    () =>
      new Promise<Response>((done) => {
        resolve = done;
      }),
  );
  const client = createRegistryClient(fetcher, () => 0);
  const first = client.refresh();
  expect(client.refresh()).toBe(first);
  resolve(response());
  await first;
  await client.refresh();
  expect(fetcher).toHaveBeenCalledTimes(1);
  client.close();
});

test("deadline covers stalled reads and cancels the body", async () => {
  vi.useFakeTimers();
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>({ cancel });
  const client = createRegistryClient(
    async () => new Response(stream, { headers: { "content-type": "text/plain" } }),
  );
  const done = client.refresh();
  await vi.advanceTimersByTimeAsync(10_000);
  await done;
  expect(cancel).toHaveBeenCalled();
  expect(client.getSnapshot().code).toBe("MARKETPLACE_CATALOG_UNAVAILABLE");
  client.close();
});

test("closing aborts requests and prevents late data or subscriber updates", async () => {
  let resolve!: (value: Response) => void;
  let signal: AbortSignal | null | undefined;
  const client = createRegistryClient((_url, init) => {
    signal = init.signal;
    return new Promise<Response>((done) => {
      resolve = done;
    });
  });
  const listener = vi.fn();
  client.subscribe(listener);
  const done = client.refresh();
  const before = listener.mock.calls.length;
  client.close();
  await done;
  expect(signal?.aborted).toBe(true);
  const cancel = vi.fn();
  const lateBody = new ReadableStream<Uint8Array>({ cancel });
  resolve(new Response(lateBody, { headers: { "content-type": "text/plain" } }));
  await Promise.resolve();
  await Promise.resolve();
  expect(cancel).toHaveBeenCalled();
  expect(client.getSnapshot().catalog).toBeNull();
  expect(listener).toHaveBeenCalledTimes(before);
  await client.refresh();
});
