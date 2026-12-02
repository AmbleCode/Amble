import { expect, test, vi } from "vitest";
import { createVerificationStatusReader } from "./verification-status";
import { notifyAccountSession } from "./session-events";

const config = { url: "https://abcdefghijklmnopqrst.supabase.co", key: "sb_publishable_fixture" };
function fixture(
  fetcher: typeof fetch = vi.fn(async () => Response.json({ required: true, verifiedUntil: null })),
) {
  const deps = {
    config: () => config,
    identity: () => ({ userId: "fixture-user", generation: 1 }),
    token: vi.fn(async () => "private-bearer"),
    current: vi.fn(() => true),
    fetcher,
  };
  return { deps, read: createVerificationStatusReader(deps) };
}
test.each([true, false])(
  "reads only the authenticated server requirement (%s)",
  async (required) => {
    const fetcher = vi.fn(async () =>
      Response.json({ required, verifiedUntil: null, private: "secret" }),
    );
    const { read } = fixture(fetcher);
    expect(await read()).toBe(required);
    expect(fetcher).toHaveBeenCalledWith(
      `${config.url}/rest/v1/rpc/lyre_voice_verification_status`,
      expect.objectContaining({
        method: "POST",
        body: "{}",
        credentials: "omit",
        redirect: "error",
        headers: expect.objectContaining({ Authorization: "Bearer private-bearer" }),
      }),
    );
  },
);
test("sign-out/account switch during token refresh stops dispatch", async () => {
  const fetcher = vi.fn();
  const { deps, read } = fixture(fetcher);
  deps.token.mockImplementation(async () => {
    deps.current.mockReturnValue(false);
    return "private-bearer";
  });
  await expect(read()).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fetcher).not.toHaveBeenCalled();
});
test("late verification cannot update a retired account, even if fetch ignores cancellation", async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi.fn(
    (_url: unknown, _input?: RequestInit) =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  const { deps, read } = fixture(fetcher);
  const pending = read();
  await Promise.resolve();
  deps.current.mockReturnValue(false);
  notifyAccountSession();
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  finish(Response.json({ required: true }));
  await expect(pending).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
test("denied, malformed, oversized and failed reads never create suspicion or expose private errors", async () => {
  for (const fetcher of [
    async () => Response.json({ required: "true" }),
    async () => Response.json({ secret: "private" }),
    async () => new Response("x".repeat(8193), { headers: { "content-type": "application/json" } }),
    async () => Response.json({ required: true }, { status: 500 }),
    async () => {
      throw new Error("private backend detail");
    },
  ])
    await expect(fixture(fetcher).read()).rejects.toThrow(/^ACCOUNT_VERIFICATION_UNAVAILABLE$/);
  await expect(
    fixture(async () => Response.json({ private: "secret" }, { status: 401 })).read(),
  ).rejects.toThrow(/^ACCOUNT_AUTH_REQUIRED$/);
});
test("a stalled response body is bounded and disposed", async () => {
  vi.useFakeTimers();
  const cancel = vi.fn();
  const { read } = fixture(
    async () =>
      new Response(new ReadableStream({ cancel }), {
        headers: { "content-type": "application/json" },
      }),
  );
  try {
    const pending = read();
    const rejected = expect(pending).rejects.toThrow("ACCOUNT_VERIFICATION_UNAVAILABLE");
    await vi.advanceTimersByTimeAsync(15000);
    await rejected;
    expect(cancel).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
