import { afterEach, expect, test, vi } from "vitest";
import { createSafetyReportingController } from "./controller.js";
const policy = {
  version: "fixture",
  recipient: "Amble Safety Reviewer",
  contact: "support@lyrestudio.net" as const,
  retentionDays: 30,
  backupNotice: "Fixture only.",
};
const receipt = {
  phase: "received" as const,
  receiptId: "11111111-1111-4111-8111-111111111111",
  receivedAt: "2030-01-01T00:00:00Z",
};
const input = {
  action: "submit" as const,
  requestId: receipt.receiptId,
  policyVersion: policy.version,
  scope: "response" as const,
  reason: "harm" as const,
  excerpt: "Benign fixture",
  comment: "",
  contact: "",
  consent: true as const,
};
function fixture(enabled = true) {
  const flag = { enabled };
  let generation = 1;
  const current = () => ({ userId: "user-fixture", generation });
  const send = vi.fn(async (request: { action: string }) =>
    request.action === "policy" ? { phase: "policy" as const, policy } : receipt,
  );
  return {
    send,
    flag,
    change: () => {
      generation++;
    },
    client: createSafetyReportingController({
      enabled: () => flag.enabled,
      current,
      authorize: async () => ({ ...current(), accessToken: "private" }),
      send,
    }),
  };
}
test("main reporting rejects unknown authority fields and submission before matching account/policy review", async () => {
  const f = fixture();
  await expect(f.client.request({ ...input, userId: "forged" })).rejects.toThrow("INVALID");
  await expect(f.client.request(input)).rejects.toThrow("REVIEW_REQUIRED");
  expect(f.send).not.toHaveBeenCalled();
  await f.client.request({ action: "policy" });
  f.change();
  await expect(f.client.request(input)).rejects.toThrow("REVIEW_REQUIRED");
});
test("main reporting returns a durable receipt only for a current reviewed account", async () => {
  const f = fixture();
  await f.client.request({ action: "policy" });
  expect(await f.client.request(input)).toEqual(receipt);
  f.send.mockResolvedValueOnce({ phase: "policy", policy });
  f.send.mockImplementationOnce(async () => {
    f.change();
    return receipt;
  });
  await expect(f.client.request(input)).rejects.toThrow("AUTH_REQUIRED");
});
test("main reporting close aborts its service lifetime and rejects further submissions", async () => {
  const f = fixture();
  await f.client.request({ action: "policy" });
  f.client.close();
  await expect(f.client.request(input)).rejects.toThrow("UNAVAILABLE");
});

afterEach(() => vi.useRealTimers());
test.each(["off", "expired", "offline", "changed"])(
  "main cached policy denies %s without a report body",
  async (mode) => {
    vi.useFakeTimers();
    const f = fixture();
    await f.client.request({ action: "policy" });
    if (mode === "off") f.flag.enabled = false;
    if (mode === "expired") vi.advanceTimersByTime(30_000);
    if (mode === "offline") f.send.mockRejectedValueOnce(new Error("offline"));
    if (mode === "changed")
      f.send.mockResolvedValueOnce({ phase: "policy", policy: { ...policy, retentionDays: 31 } });
    await expect(f.client.request(input)).rejects.toThrow();
    expect(f.send.mock.calls.every(([request]) => request.action === "policy")).toBe(true);
  },
);
test("main default off refuses before parsing or authorizing", async () => {
  vi.stubEnv("AMBLE_SAFETY_REPORTS_ENABLED", "false");
  const authorize = vi.fn();
  const send = vi.fn();
  const client = createSafetyReportingController({ current: () => null, authorize, send });
  try {
    await expect(
      client.request({
        get action() {
          throw new Error("must not read");
        },
      }),
    ).rejects.toThrow("SETUP_REQUIRED");
    expect(authorize).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  } finally {
    client.close();
    vi.unstubAllEnvs();
  }
});
