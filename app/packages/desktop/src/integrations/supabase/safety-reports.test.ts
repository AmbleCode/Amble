import { expect, test, vi, afterEach } from "vitest";
afterEach(() => vi.useRealTimers());
import { createSafetyReportTransport } from "./safety-reports.js";
const config = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_fixture_public_key_1234",
};
test.each(["deadline", "dispose"])(
  "main report %s settles a stalled body when source cancellation hangs",
  async (mode) => {
    vi.useFakeTimers();
    const cancel = vi.fn(() => new Promise<void>(() => {}));
    const fetcher = vi.fn(async () => new Response(new ReadableStream<Uint8Array>({ cancel })));
    const lifetime = new AbortController();
    const send = createSafetyReportTransport(config, fetcher);
    const operation = send({ action: "policy" }, "private-access", lifetime.signal);
    const denied = expect(operation).rejects.toThrow("SAFETY_REPORT_UNAVAILABLE");
    for (let step = 0; step < 4; step++) await Promise.resolve();
    if (mode === "dispose") lifetime.abort();
    else await vi.advanceTimersByTimeAsync(15000);
    await denied;
    expect(cancel).toHaveBeenCalledOnce();
  },
);
test("report service transport fixes origin, aborts terminal body denials and removes provider details", async () => {
  for (const response of [
    new Response("x".repeat(8193)),
    Response.json({ code: "private-provider-error" }, { status: 500 }),
    Response.json({ phase: "received", receiptId: "bad", receivedAt: "bad" }),
  ]) {
    let signal: AbortSignal | undefined;
    const fetcher = vi.fn(async (_url: RequestInfo | URL, options?: RequestInit) => {
      signal = options?.signal ?? undefined;
      return response;
    });
    const send = createSafetyReportTransport(config, fetcher);
    await expect(
      send({ action: "policy" }, "private-access", new AbortController().signal),
    ).rejects.toThrow("SAFETY_REPORT_UNAVAILABLE");
    expect(signal?.aborted).toBe(true);
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      `${config.projectUrl}/functions/v1/amble-safety-reports`,
    );
  }
});
test("report requests ask the receiver to name a role, not a person", async () => {
  const policy = {
    version: "v1",
    recipient: "Amble Safety Reviewer",
    contact: "support@lyrestudio.net",
    retentionDays: 30,
    backupNotice: "Backup retention disclosure.",
  };
  const fetcher = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) =>
    Response.json({ phase: "policy", policy }),
  );
  const send = createSafetyReportTransport(config, fetcher);
  await expect(
    send({ action: "policy" }, "private-access", new AbortController().signal),
  ).resolves.toEqual({ phase: "policy", policy });
  expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({
    "x-amble-report-recipient": "role",
  });
});
test("invalid public receiver config denies transport construction", () => {
  expect(() =>
    createSafetyReportTransport({ ...config, projectUrl: "https://attacker.test" }),
  ).toThrow();
});
