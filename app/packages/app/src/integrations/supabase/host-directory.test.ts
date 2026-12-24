import { afterEach, expect, test, vi } from "vitest";
import { createHostDirectoryListTransport } from "./host-directory";

const config = {
  url: "https://abcdefghijklmnopqrst.supabase.co",
  key: "sb_publishable_fixture_public_key_1234",
};
const token = "account-token-fixture";
const empty = { entries: [] };
afterEach(() => vi.useRealTimers());

test("recurring reads use the authenticated RPC without sending an identity or invoking Edge", async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(empty));
  const read = createHostDirectoryListTransport(config, fetcher);
  expect(await read(token)).toEqual(empty);
  expect(await read(token)).toEqual(empty);
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [url, options] of fetcher.mock.calls) {
    expect(url).toBe(config.url + "/rest/v1/rpc/amble_host_directory_list");
    expect(options).toMatchObject({
      method: "POST",
      body: "{}",
      credentials: "omit",
      redirect: "error",
      headers: { Authorization: "Bearer " + token, apikey: config.key },
    });
    expect(options!.signal!.aborted).toBe(true);
  }
});

test("an older service falls back once, caches only missing capability, and later reprobes", async () => {
  let now = 0;
  const fetcher = vi
    .fn<typeof fetch>()
    .mockImplementation(async (url) =>
      String(url).includes("/rest/")
        ? Response.json({ code: "PGRST202" }, { status: 404 })
        : Response.json(empty),
    );
  const read = createHostDirectoryListTransport(config, fetcher, () => now);
  await read(token);
  await read("another-account-token");
  expect(fetcher.mock.calls.map(([url]) => String(url).includes("/rest/"))).toEqual([
    true,
    false,
    false,
  ]);
  expect(fetcher.mock.calls[2]![1]!.headers).toMatchObject({
    Authorization: "Bearer another-account-token",
  });
  now = 30 * 60_000;
  await read(token);
  expect(fetcher.mock.calls.map(([url]) => String(url).includes("/rest/"))).toEqual([
    true,
    false,
    false,
    true,
    false,
  ]);
});

test.each([401, 403, 429, 500, 404])(
  "HTTP %s without an exact missing-RPC response never falls back",
  async (status) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ code: "denied" }, { status }));
    await expect(createHostDirectoryListTransport(config, fetcher)(token)).rejects.toThrow(
      "ACCOUNT_ACCESS_UNAVAILABLE",
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);

test.each([{ denied: "auth" }, { denied: "rate" }, { entries: [], userId: "injected" }])(
  "invalid/denied successful bodies remain unavailable",
  async (body) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(body));
    await expect(createHostDirectoryListTransport(config, fetcher)(token)).rejects.toThrow(
      "ACCOUNT_ACCESS_UNAVAILABLE",
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  },
);

test("lifetime cancellation retires a pending body without falling back", async () => {
  let canceled = false;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      new ReadableStream<Uint8Array>({
        cancel() {
          canceled = true;
        },
      }),
      { headers: { "content-type": "application/json" } },
    ),
  );
  const lifetime = new AbortController();
  const work = createHostDirectoryListTransport(config, fetcher)(token, lifetime.signal);
  await Promise.resolve();
  lifetime.abort();
  await expect(work).rejects.toThrow("ACCOUNT_ACCESS_UNAVAILABLE");
  expect(canceled).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("oversized and malformed bodies are discarded without exposing service content", async () => {
  for (const body of ["x".repeat(65537), "private-bearer-is-not-json"]) {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(body, { headers: { "content-type": "application/json" } }));
    await expect(createHostDirectoryListTransport(config, fetcher)(token)).rejects.toThrow(
      "ACCOUNT_ACCESS_UNAVAILABLE",
    );
  }
});
