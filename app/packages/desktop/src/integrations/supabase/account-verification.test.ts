import { expect, test, vi } from "vitest";
import { createAccountVerificationTransport } from "./account-verification.js";
const config = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_abcdefghijklmnop",
};
const identity = () => ({ accessToken: "private-bearer", signal: new AbortController().signal });
test.each([true, false])(
  "Main reads the fixed authenticated status RPC (%s), without creating a challenge",
  async (required) => {
    const fetcher = vi.fn(async () =>
      Response.json({ required, verifiedUntil: null, private: "secret" }),
    );
    expect(await createAccountVerificationTransport(config, fetcher)(identity())).toBe(required);
    expect(fetcher).toHaveBeenCalledWith(
      `${config.projectUrl}/rest/v1/rpc/lyre_voice_verification_status`,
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
test("invalid, oversized, redirected and unavailable verification results remain bounded", async () => {
  for (const fetcher of [
    async () => Response.json({ required: "true" }),
    async () => new Response("x".repeat(8193), { headers: { "content-type": "application/json" } }),
    async () => Response.json({ required: true }, { status: 500 }),
    async () => {
      const response = Response.json({ required: true });
      Object.defineProperty(response, "url", { value: "https://foreign.example" });
      return response;
    },
    async () => {
      throw new Error("private backend details");
    },
  ])
    await expect(createAccountVerificationTransport(config, fetcher)(identity())).rejects.toThrow(
      /^ACCOUNT_VERIFICATION_UNAVAILABLE$/,
    );
});
test("authentication denial and retired identities cannot dispatch", async () => {
  await expect(
    createAccountVerificationTransport(
      config,
      async () => new Response("private", { status: 401 }),
    )(identity()),
  ).rejects.toThrow(/^ACCOUNT_AUTH_REQUIRED$/);
  const controller = new AbortController();
  controller.abort();
  const fetcher = vi.fn();
  await expect(
    createAccountVerificationTransport(
      config,
      fetcher,
    )({ ...identity(), signal: controller.signal }),
  ).rejects.toThrow(/^ACCOUNT_AUTH_REQUIRED$/);
  expect(fetcher).not.toHaveBeenCalled();
});
test("timeout closes a stalled body and releases its timer", async () => {
  vi.useFakeTimers();
  const cancel = vi.fn();
  const read = createAccountVerificationTransport(
    config,
    async () =>
      new Response(new ReadableStream({ cancel }), {
        headers: { "content-type": "application/json" },
      }),
  );
  try {
    const rejected = expect(read(identity())).rejects.toThrow("ACCOUNT_VERIFICATION_UNAVAILABLE");
    await vi.advanceTimersByTimeAsync(15000);
    await rejected;
    expect(cancel).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
