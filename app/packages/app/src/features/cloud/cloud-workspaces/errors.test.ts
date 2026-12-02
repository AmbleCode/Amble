import { afterEach, describe, expect, it, vi } from "vitest";
import { cloudWakeFailureMessage } from "./errors";

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/features/cloud/amble-cloud");
});

async function messageFor(purchase: boolean): Promise<string> {
  vi.doMock("@/features/cloud/amble-cloud", () => ({
    isAmbleCloudPurchaseAvailable: () => purchase,
  }));
  const { cloudErrorMessage } = await import("./errors");
  return cloudErrorMessage("CLOUD_SUBSCRIPTION_REQUIRED");
}

describe("cloud error copy by platform", () => {
  it("tells web and desktop to add Amble Cloud", async () => {
    expect(await messageFor(true)).toMatch(/add amble cloud/i);
  });

  it("states the requirement on phones without steering to a purchase elsewhere", async () => {
    const message = await messageFor(false);
    expect(message).toMatch(/active amble cloud plan/i);
    expect(message).toMatch(/data are kept/i);
    expect(message).not.toMatch(/\badd\b|subscribe|buy|website|web/i);
  });
});

describe("cloud wake failure copy", () => {
  it("names the next action for allowance, access and unknown results", () => {
    expect(cloudWakeFailureMessage("CLOUD_QUOTA_EXCEEDED")).toMatch(/spending limit/i);
    expect(cloudWakeFailureMessage("CLOUD_ACCESS_DENIED")).toMatch(/owner|owns it/i);
    expect(cloudWakeFailureMessage("CLOUD_RESULT_UNKNOWN")).toMatch(/refresh/i);
    expect(cloudWakeFailureMessage("CLOUD_SUBSCRIPTION_REQUIRED")).toMatch(/amble cloud/i);
    expect(cloudWakeFailureMessage("CLOUD_SUBSCRIPTION_REQUIRED")).toMatch(/data are kept/i);
  });
});
