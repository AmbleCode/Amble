import { expect, test, vi, afterEach } from "vitest";
import { createSafetyReportTransport } from "./transport.native";
import { fixtureDraft, fixturePolicy, fixtureReceipt } from "./fixtures.test-support";
const f = vi.hoisted(() => ({
  enabled: true,
  generation: 1,
  token: "private-access",
  fetcher: vi.fn(),
}));
vi.mock("./config", () => ({
  isSafetyReportingEnabled: () => f.enabled,
  REPORT_POLICY_TTL_MS: 30_000,
}));
vi.mock("expo/fetch", () => ({ fetch: (...args: unknown[]) => f.fetcher(...args) }));
vi.mock("@/features/account-billing/account", () => ({
  accountServiceConfiguration: () => ({
    url: "https://abcdefghijklmnopqrst.supabase.co",
    key: "public-fixture",
  }),
  getAccountAccessToken: async () => f.token,
  getAccountSessionGeneration: () => f.generation,
}));
afterEach(() => {
  vi.useRealTimers();
  f.enabled = true;
  f.generation = 1;
  f.token = "private-access";
  f.fetcher.mockReset();
});
test("native token promise cannot tag account A credentials with account B generation", async () => {
  const client = createSafetyReportTransport();
  f.fetcher.mockResolvedValue(Response.json({ phase: "policy", policy: fixturePolicy }));
  const operation = client.request({ action: "policy" });
  f.generation++;
  await expect(operation).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(f.fetcher).not.toHaveBeenCalled();
  client.close();
});
test.each(["deadline", "close"])(
  "native %s settles a stalled body even if source cancellation never finishes",
  async (mode) => {
    vi.useFakeTimers();
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    f.fetcher.mockResolvedValue(new Response(new ReadableStream<Uint8Array>({ cancel })));
    const client = createSafetyReportTransport();
    const operation = client.request({ action: "policy" });
    const denied = expect(operation).rejects.toThrow("SAFETY_REPORT_UNAVAILABLE");
    for (let step = 0; step < 6; step++) await Promise.resolve();
    if (mode === "close") client.close();
    else await vi.advanceTimersByTimeAsync(15000);
    await denied;
    expect(cancel).toHaveBeenCalledOnce();
    client.close();
  },
);
const submission = {
  ...fixtureDraft,
  action: "submit" as const,
  requestId: fixtureReceipt.receiptId,
  policyVersion: fixturePolicy.version,
};
test("native reporting reviews the current account before explicit send and denies a switched identity", async () => {
  const client = createSafetyReportTransport();
  await expect(client.request(submission)).rejects.toThrow("REVIEW_REQUIRED");
  expect(f.fetcher).not.toHaveBeenCalled();
  f.fetcher.mockResolvedValueOnce(Response.json({ phase: "policy", policy: fixturePolicy }));
  await client.request({ action: "policy" });
  f.generation++;
  await expect(client.request(submission)).rejects.toThrow("REVIEW_REQUIRED");
  expect(f.fetcher).toHaveBeenCalledOnce();
  client.close();
});
test("native reporting aborts terminal HTTP and excludes malformed/private response data", async () => {
  const client = createSafetyReportTransport();
  let signal: AbortSignal | undefined;
  f.fetcher.mockImplementationOnce(async (_url: string, options: { signal: AbortSignal }) => {
    signal = options.signal;
    return new Response("private".repeat(2000));
  });
  await expect(client.request({ action: "policy" })).rejects.toThrow("SAFETY_REPORT_UNAVAILABLE");
  expect(signal?.aborted).toBe(true);
  client.close();
});
test("native reporting ignores a late response after disposal and stops its HTTP", async () => {
  const client = createSafetyReportTransport();
  let resolve!: (response: Response) => void;
  let signal: AbortSignal | undefined;
  f.fetcher.mockImplementationOnce((_url: string, options: { signal: AbortSignal }) => {
    signal = options.signal;
    return new Promise<Response>((done) => {
      resolve = done;
    });
  });
  const operation = client.request({ action: "policy" });
  await vi.waitFor(() => expect(f.fetcher).toHaveBeenCalledOnce());
  client.close();
  resolve(Response.json({ phase: "policy", policy: fixturePolicy }));
  await expect(operation).rejects.toThrow("SAFETY_REPORT_UNAVAILABLE");
  expect(signal?.aborted).toBe(true);
});

test("native off never fetches policy or report content", async () => {
  f.enabled = false;
  const client = createSafetyReportTransport();
  await expect(client.request({ action: "policy" })).rejects.toThrow("SETUP_REQUIRED");
  await expect(client.request(submission)).rejects.toThrow("SETUP_REQUIRED");
  expect(f.fetcher).not.toHaveBeenCalled();
  client.close();
});
test.each(["off", "expired", "receiver-off", "changed", "switch"])(
  "native cached enabled policy denies %s without transmitting a report",
  async (mode) => {
    vi.useFakeTimers();
    const client = createSafetyReportTransport();
    f.fetcher.mockResolvedValueOnce(Response.json({ phase: "policy", policy: fixturePolicy }));
    await client.request({ action: "policy" });
    if (mode === "off") f.enabled = false;
    if (mode === "expired") vi.advanceTimersByTime(30_000);
    if (mode === "receiver-off")
      f.fetcher.mockResolvedValueOnce(
        Response.json({ code: "SAFETY_REPORT_SETUP_REQUIRED" }, { status: 503 }),
      );
    if (mode === "changed")
      f.fetcher.mockResolvedValueOnce(
        Response.json({ phase: "policy", policy: { ...fixturePolicy, retentionDays: 31 } }),
      );
    if (mode === "switch")
      f.fetcher.mockImplementationOnce(async () => {
        f.generation++;
        return Response.json({ phase: "policy", policy: fixturePolicy });
      });
    await expect(client.request(submission)).rejects.toThrow();
    for (const [, options] of f.fetcher.mock.calls)
      expect(JSON.parse(options.body)).toEqual({ action: "policy" });
    client.close();
  },
);
test("native explicitly enabled dormant path reconfirms policy and receives a receipt", async () => {
  const client = createSafetyReportTransport();
  f.fetcher.mockResolvedValueOnce(Response.json({ phase: "policy", policy: fixturePolicy }));
  await client.request({ action: "policy" });
  f.fetcher.mockResolvedValueOnce(Response.json({ phase: "policy", policy: fixturePolicy }));
  f.fetcher.mockResolvedValueOnce(Response.json(fixtureReceipt));
  expect(await client.request(submission)).toEqual(fixtureReceipt);
  expect(f.fetcher.mock.calls.map(([, options]) => JSON.parse(options.body).action)).toEqual([
    "policy",
    "policy",
    "submit",
  ]);
  client.close();
});
