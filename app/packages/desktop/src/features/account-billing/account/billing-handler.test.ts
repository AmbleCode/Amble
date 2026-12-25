import { expect, test, vi } from "vitest";
import { publicBillingStatus } from "../../../integrations/supabase/billing.js";
import { AccountController } from "./controller.js";
import { createAccountBillingHandler } from "./handlers.js";

function fixture() {
  const controller = new AccountController({
    client: null,
    storage: { read: vi.fn(), write: vi.fn() },
  });
  const billing = vi
    .spyOn(controller, "billing")
    .mockResolvedValue(publicBillingStatus({ enabled: true, status: "free" }));
  return {
    billing,
    handler: createAccountBillingHandler(controller, (event) => event === "trusted"),
  };
}

test("Store policy retains account status and denies purchase mutations after authentication and validation", async () => {
  const controller = new AccountController({
    client: null,
    storage: { read: vi.fn(), write: vi.fn() },
  });
  const billing = vi
    .spyOn(controller, "billing")
    .mockResolvedValue(publicBillingStatus({ enabled: true, status: "free" }));
  const gate = vi.fn((action: string) => {
    if (action !== "status") throw new Error("MAC_APP_STORE_UNAVAILABLE");
  });
  const handler = createAccountBillingHandler(controller, (event) => event === "trusted", gate);
  await expect(
    handler(
      "guest",
      new Proxy(
        {},
        {
          ownKeys() {
            throw new Error("parsed");
          },
        },
      ),
    ),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  await expect(handler("trusted", { action: "checkout", tier: "unknown" })).rejects.toThrow(
    "ACCOUNT_REQUEST_INVALID",
  );
  expect(gate).not.toHaveBeenCalled();
  await handler("trusted", { action: "status" });
  expect(billing).toHaveBeenCalledOnce();
  await expect(
    handler("trusted", { action: "checkout", interval: "month", tier: "ai" }),
  ).rejects.toThrow("MAC_APP_STORE_UNAVAILABLE");
  expect(billing).toHaveBeenCalledOnce();
});

test("billing IPC denies guests before inspecting their payload", async () => {
  const { handler, billing } = fixture();
  const input = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error("payload inspected");
      },
    },
  );
  await expect(handler("guest", input)).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(billing).not.toHaveBeenCalled();
});

test("billing IPC only accepts a known action, the monthly interval and a known tier", async () => {
  const { handler, billing } = fixture();
  for (const input of [
    null,
    "status",
    [],
    { action: "fetch" },
    { action: "status", hostId: "forged" },
    { action: "status", accessToken: "forged" },
    { action: "status", interval: "month" },
    { action: "status", tier: "ai" },
    { action: "checkout" },
    { action: "checkout", interval: "quarter" },
    // Seats belong to a Business checkout only, as a whole number.
    { action: "checkout", interval: "month", tier: "business" },
    { action: "checkout", interval: "year", tier: "business", seats: 2.5 },
    { action: "checkout", interval: "year", tier: "ai", seats: 3 },
    { action: "status", seats: 3 },
    { action: "status", founding: true },
    { action: "checkout", interval: "month", tier: "premium", founding: false },
    { action: "checkout", interval: "year", tier: "premium", founding: true },
    { action: "checkout", interval: "month", tier: "ai", founding: true },
    { action: "checkout", interval: "month", tier: "enterprise" },
    { action: "portal", tier: "ai" },
    // The Amble Cloud add-on is selectable at checkout only, never as a plan change or elsewhere.
    { action: "upgrade", tier: "cloud" },
    { action: "status", tier: "cloud" },
    { action: "portal", tier: "cloud" },
    { action: "checkout", interval: "quarter", tier: "cloud" },
    // An upgrade must name a server-owned target tier and never an interval.
    { action: "upgrade" },
    { action: "upgrade", tier: "enterprise" },
    { action: "upgrade", interval: "month", tier: "ai" },
    // Only a redemption carries a code, in the same bounded shape main sends.
    { action: "redeem" },
    { action: "redeem", code: "bad code!" },
    { action: "redeem", code: "x".repeat(41) },
    { action: "status", code: "AMBLE-7K2M9Q" },
    { action: "checkout", interval: "month", code: "AMBLE-7K2M9Q" },
  ])
    await expect(handler("trusted", input)).rejects.toThrow("ACCOUNT_REQUEST_INVALID");
  expect(billing).not.toHaveBeenCalled();
});

test("billing IPC delegates validated actions to the private controller", async () => {
  const { handler, billing } = fixture();
  const result = await handler("trusted", { action: "status" });
  expect(result).toEqual(publicBillingStatus({ enabled: true, status: "free" }));
  await handler("trusted", { action: "checkout", interval: "month" });
  await handler("trusted", { action: "checkout", interval: "month", tier: "ai" });
  await handler("trusted", { action: "checkout", interval: "month", tier: "cloud" });
  await handler("trusted", { action: "checkout", interval: "year", tier: "premium" });
  await handler("trusted", {
    action: "checkout",
    interval: "month",
    tier: "premium",
    founding: true,
  });
  await handler("trusted", { action: "checkout", interval: "year", tier: "business", seats: 4 });
  await handler("trusted", { action: "portal" });
  await handler("trusted", { action: "upgrade", tier: "ai" });
  await handler("trusted", { action: "referral" });
  await handler("trusted", { action: "redeem", code: "AMBLE-7K2M9Q" });
  expect(billing.mock.calls).toEqual([
    ["status", undefined, undefined, undefined, undefined, undefined],
    ["checkout", "month", undefined, undefined, undefined, undefined],
    ["checkout", "month", "ai", undefined, undefined, undefined],
    ["checkout", "month", "cloud", undefined, undefined, undefined],
    ["checkout", "year", "premium", undefined, undefined, undefined],
    ["checkout", "month", "premium", undefined, undefined, true],
    ["checkout", "year", "business", undefined, 4, undefined],
    ["portal", undefined, undefined, undefined, undefined, undefined],
    ["upgrade", undefined, "ai", undefined, undefined, undefined],
    ["referral", undefined, undefined, undefined, undefined, undefined],
    ["redeem", undefined, undefined, "AMBLE-7K2M9Q", undefined, undefined],
  ]);
});
