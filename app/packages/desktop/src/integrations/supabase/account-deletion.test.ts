import { expect, test, vi } from "vitest";
import { createAccountDeletionTransport } from "./account-deletion.js";
const config = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_fixture_public_key_1234",
};
test("main transport binds the service URL and keeps receipt capabilities out of request bodies", async () => {
  let signal: AbortSignal | undefined;
  const fetcher = vi.fn(async (_url: RequestInfo | URL, options?: RequestInit) => {
    signal = options?.signal as AbortSignal;
    return Response.json({ phase: "completed" });
  });
  const send = createAccountDeletionTransport(config, fetcher);
  expect(
    await send({ action: "status" }, { receipt: "a".repeat(64) }, new AbortController().signal),
  ).toEqual({ phase: "completed" });
  expect(fetcher.mock.calls[0]?.[0]).toBe(
    `${config.projectUrl}/functions/v1/amble-account-deletion/receipt`,
  );
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
    method: "POST",
    redirect: "error",
    body: "{}",
    headers: { apikey: config.publishableKey, "x-amble-deletion-receipt": "a".repeat(64) },
  });
  expect(signal?.aborted).toBe(true);
});
test("malformed or excessive backend responses and wrong action phases cannot manufacture deletion", async () => {
  for (const response of [
    Response.json({ phase: "completed", userId: "private" }),
    Response.json({ phase: "none" }),
    new Response("x".repeat(9000)),
    Response.json({ code: "private upstream error" }, { status: 503 }),
  ]) {
    let signal: AbortSignal | undefined;
    const send = createAccountDeletionTransport(config, async (_url, options) => {
      signal = options?.signal as AbortSignal;
      return response;
    });
    await expect(
      send({ action: "prepare" }, { accessToken: "private" }, new AbortController().signal),
    ).rejects.toThrow("ACCOUNT_DELETION_RETRY_REQUIRED");
    expect(signal?.aborted).toBe(true);
  }
});
test("service setup denial is preserved while disposal aborts an active HTTP request", async () => {
  const unavailable = createAccountDeletionTransport(config, async () =>
    Response.json({ code: "ACCOUNT_DELETION_SETUP_REQUIRED" }, { status: 503 }),
  );
  await expect(
    unavailable({ action: "prepare" }, { accessToken: "private" }, new AbortController().signal),
  ).rejects.toThrow("SETUP_REQUIRED");
  const lifetime = new AbortController();
  const send = createAccountDeletionTransport(config, async (_url, options) => {
    lifetime.abort();
    expect(options?.signal?.aborted).toBe(true);
    throw new Error("private cancelled request");
  });
  await expect(
    send({ action: "prepare" }, { accessToken: "private" }, lifetime.signal),
  ).rejects.toThrow("ACCOUNT_DELETION_RETRY_REQUIRED");
});
