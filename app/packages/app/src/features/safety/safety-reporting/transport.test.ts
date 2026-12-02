import { afterEach, expect, test, vi } from "vitest";
import { createSafetyReportTransport } from "./transport";
import { fixtureDraft, fixturePolicy, fixtureReceipt } from "./fixtures.test-support";
const f = vi.hoisted(() => ({ enabled: false, request: vi.fn() }));
vi.mock("./config", () => ({ isSafetyReportingEnabled: () => f.enabled }));
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ safetyReporting: { request: f.request } }),
}));
afterEach(() => {
  f.enabled = false;
  f.request.mockReset();
});
test("web/desktop off never invokes IPC even for a direct submission", async () => {
  const client = createSafetyReportTransport();
  await expect(client.request({ action: "policy" })).rejects.toThrow("SETUP_REQUIRED");
  await expect(
    client.request({
      ...fixtureDraft,
      action: "submit",
      requestId: fixtureReceipt.receiptId,
      policyVersion: fixturePolicy.version,
    }),
  ).rejects.toThrow("SETUP_REQUIRED");
  expect(f.request).not.toHaveBeenCalled();
  client.close();
});
test("explicitly enabled web bridge remains available for the dormant path", async () => {
  f.enabled = true;
  f.request.mockResolvedValue({ phase: "policy", policy: fixturePolicy });
  const client = createSafetyReportTransport();
  expect(await client.request({ action: "policy" })).toEqual({
    phase: "policy",
    policy: fixturePolicy,
  });
  expect(f.request).toHaveBeenCalledOnce();
  client.close();
});
