import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/account-billing/account", () => ({ getAccountBridge: () => undefined }));

import { messageFor } from "./upgrade";

const KNOWN: ReadonlyArray<[string, string]> = [
  [
    "BILLING_SETUP_REQUIRED",
    "This plan's price is not set up correctly yet, so checkout is paused. Nothing has been charged.",
  ],
  [
    "BILLING_UNAVAILABLE",
    "Amble billing could not be reached. Check your connection and try again.",
  ],
  ["BILLING_BUSY", "Billing is already processing a change. Try again shortly."],
  [
    "BILLING_MANAGE_EXISTING",
    "A checkout or subscription already exists. Refresh your billing status and try again.",
  ],
  ["BILLING_REQUEST_INVALID", "That choice is not valid. Check the billing term and try again."],
  [
    "BILLING_TIER_UNAVAILABLE",
    "That plan or billing term is not for sale right now. Nothing has been charged.",
  ],
  [
    "BILLING_CLOUD_INCLUDED",
    "Amble Cloud is already included in your Amble Pro plan, so there is nothing to buy.",
  ],
  [
    "BILLING_ALREADY_SUBSCRIBED",
    "You already have an active subscription for this plan. Manage your existing subscription instead.",
  ],
  [
    "BILLING_DOWNGRADE_NOT_ALLOWED",
    "Available when your current paid period ends. You cannot switch to a lower plan while the current plan is still active.",
  ],
  ["ACCOUNT_AUTH_REQUIRED", "Sign in again to start an upgrade."],
  ["ACCOUNT_SUSPENDED", "This account is suspended. Contact support."],
  [
    "ACCOUNT_SERVER_CONFLICT",
    "This account is signed in on another server. Sign out there first, then try again.",
  ],
  ["ACCOUNT_UNAVAILABLE", "Could not verify your account. Check your connection and try again."],
];

describe("billing refusals render a human message", () => {
  it("maps every known code to a distinct, actionable message", () => {
    const seen = new Set<string>();
    for (const [code, text] of KNOWN) {
      expect(messageFor(code)).toBe(text);
      expect(text).not.toContain("[object Object]");
      expect(seen.has(text)).toBe(false);
      seen.add(text);
    }
  });

  it("prefers the server-authored detail for the two period-end codes", () => {
    const detail =
      "Your ai plan is still active. You can switch to premium on or after 2026-10-16T00:00:00.000Z.";
    expect(messageFor("BILLING_DOWNGRADE_NOT_ALLOWED", detail)).toBe(detail);
    expect(messageFor("BILLING_ALREADY_SUBSCRIBED", "already active")).toBe("already active");
  });

  it("never string-coerces a non-string detail into [object Object]", () => {
    const objectDetail = { toString: () => "[object Object]" };
    expect(messageFor("BILLING_ALREADY_SUBSCRIBED", objectDetail as never)).toBe(
      "You already have an active subscription for this plan. Manage your existing subscription instead.",
    );
    expect(messageFor("BILLING_BUSY", objectDetail as never)).toBe(
      "Billing is already processing a change. Try again shortly.",
    );
    expect(messageFor("BILLING_DOWNGRADE_NOT_ALLOWED", objectDetail as never)).not.toContain(
      "[object Object]",
    );
  });

  it("degrades an unknown code to the generic message, never a raw object", () => {
    const text = messageFor("BILLING_SOMETHING_NEW", { nope: true } as never);
    expect(text).toBe("Upgrades are unavailable right now. Nothing has been charged.");
    expect(text).not.toContain("[object Object]");
    expect(messageFor(null)).not.toContain("[object Object]");
  });
});
