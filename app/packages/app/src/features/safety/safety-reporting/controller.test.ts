import { afterEach, expect, test, vi } from "vitest";
import { createReportSender, type ReportTransport } from "./controller";
import { fixtureDraft, fixturePolicy, fixtureReceipt } from "./fixtures.test-support";
function fixture(enabled = true) {
  const flag = { enabled };
  const request = vi.fn<ReportTransport["request"]>(async (input) =>
    input.action === "policy" ? { phase: "policy", policy: fixturePolicy } : fixtureReceipt,
  );
  const close = vi.fn();
  let id = 0;
  return {
    flag,
    request,
    close,
    sender: createReportSender(
      { request, close },
      () => `${(++id).toString().padStart(8, "0")}-1111-4111-8111-111111111111`,
      () => flag.enabled,
    ),
  };
}
afterEach(() => vi.useRealTimers());
test("off blocks policy and direct submission without a transport call", async () => {
  const f = fixture(false);
  await expect(f.sender.policy()).rejects.toThrow("SETUP_REQUIRED");
  await expect(f.sender.submit(fixtureDraft, fixturePolicy.version)).rejects.toThrow(
    "SETUP_REQUIRED",
  );
  expect(f.request).not.toHaveBeenCalled();
});
test("reports require valid selected content and explicit consent before any request", async () => {
  const f = fixture();
  await expect(
    f.sender.submit({ ...fixtureDraft, excerpt: "", comment: "" }, fixturePolicy.version),
  ).rejects.toThrow("INVALID");
  await expect(
    f.sender.submit({ ...fixtureDraft, excerpt: "x".repeat(8001) }, fixturePolicy.version),
  ).rejects.toThrow("INVALID");
  expect(f.request).not.toHaveBeenCalled();
});
test("enabled submission still requires prior review", async () => {
  const f = fixture();
  await expect(f.sender.submit(fixtureDraft, fixturePolicy.version)).rejects.toThrow(
    "REVIEW_REQUIRED",
  );
  expect(f.request).not.toHaveBeenCalled();
});
test("failed draft retries retain request ID; editing creates a distinct explicit report", async () => {
  const f = fixture();
  await f.sender.policy();
  f.request.mockImplementationOnce(async () => ({ phase: "policy", policy: fixturePolicy }));
  f.request.mockRejectedValueOnce(new Error("offline"));
  await expect(f.sender.submit(fixtureDraft, fixturePolicy.version)).rejects.toThrow("offline");
  expect(await f.sender.submit(fixtureDraft, fixturePolicy.version)).toEqual(fixtureReceipt);
  await f.sender.submit({ ...fixtureDraft, comment: "Edited deliberately" }, fixturePolicy.version);
  const inputs = f.request.mock.calls
    .map(([input]) => input)
    .filter((input) => input.action === "submit");
  expect(inputs[0]).toEqual(inputs[1]);
  expect(inputs[2]).not.toEqual(inputs[1]);
});
test.each(["off", "expired", "offline", "changed"])(
  "cached enabled policy cannot submit after %s",
  async (mode) => {
    vi.useFakeTimers();
    const f = fixture();
    await f.sender.policy();
    if (mode === "off") f.flag.enabled = false;
    if (mode === "expired") vi.advanceTimersByTime(30_000);
    if (mode === "offline") f.request.mockRejectedValueOnce(new Error("offline"));
    if (mode === "changed")
      f.request.mockResolvedValueOnce({
        phase: "policy",
        policy: { ...fixturePolicy, retentionDays: 31 },
      });
    await expect(f.sender.submit(fixtureDraft, fixturePolicy.version)).rejects.toThrow();
    expect(f.request.mock.calls.every(([input]) => input.action === "policy")).toBe(true);
    if (["off", "expired"].includes(mode)) expect(f.request).toHaveBeenCalledOnce();
  },
);
test("closing during a fresh-policy check prevents a body and malformed receipt never becomes received", async () => {
  const f = fixture();
  await f.sender.policy();
  let resolve!: (value: Awaited<ReturnType<ReportTransport["request"]>>) => void;
  f.request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const operation = f.sender.submit(fixtureDraft, fixturePolicy.version);
  f.sender.close();
  resolve({ phase: "policy", policy: fixturePolicy });
  await expect(operation).rejects.toThrow("UNAVAILABLE");
  expect(f.close).toHaveBeenCalledOnce();
  expect(f.request.mock.calls.every(([input]) => input.action === "policy")).toBe(true);
  const g = fixture();
  await g.sender.policy();
  g.request.mockImplementationOnce(async () => ({ phase: "policy", policy: fixturePolicy }));
  g.request.mockResolvedValueOnce({ phase: "policy", policy: fixturePolicy });
  await expect(g.sender.submit(fixtureDraft, fixturePolicy.version)).rejects.toThrow("UNAVAILABLE");
});

test("a late receipt after disposal never becomes received", async () => {
  const f = fixture();
  await f.sender.policy();
  f.request.mockResolvedValueOnce({ phase: "policy", policy: fixturePolicy });
  let resolve!: (value: typeof fixtureReceipt) => void;
  f.request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const operation = f.sender.submit(fixtureDraft, fixturePolicy.version);
  await vi.waitFor(() =>
    expect(f.request.mock.calls.some(([input]) => input.action === "submit")).toBe(true),
  );
  f.sender.close();
  resolve(fixtureReceipt);
  await expect(operation).rejects.toThrow("UNAVAILABLE");
  expect(f.close).toHaveBeenCalledOnce();
});
