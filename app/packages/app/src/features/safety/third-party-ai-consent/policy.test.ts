import { expect, test } from "vitest";
import { isProviderAllowedByConsentPolicy, platformRequiresThirdPartyAiConsent } from "./policy";

test("iOS and Android require the third-party AI opt-in", () => {
  expect(platformRequiresThirdPartyAiConsent("ios")).toBe(true);
  expect(platformRequiresThirdPartyAiConsent("android")).toBe(true);
  for (const platform of ["web", "windows", "macos", ""])
    expect(platformRequiresThirdPartyAiConsent(platform)).toBe(false);
});

test("store desktop requires consent while direct desktop and browser remain unchanged", () => {
  expect(platformRequiresThirdPartyAiConsent("web", "mac-app-store-host")).toBe(true);
  expect(platformRequiresThirdPartyAiConsent("web", "direct")).toBe(false);
  expect(platformRequiresThirdPartyAiConsent("macos", "direct")).toBe(false);
});

test("a required opt-in denies every provider the user has not granted", () => {
  expect(isProviderAllowedByConsentPolicy(true, [], "managed-voice")).toBe(false);
  expect(isProviderAllowedByConsentPolicy(true, ["managed-voice"], "managed-voice")).toBe(true);
});

test("a platform that does not require the opt-in allows the share without a grant", () => {
  expect(isProviderAllowedByConsentPolicy(false, [], "managed-voice")).toBe(true);
});

test("revoking a grant denies the next share on a consent platform only", () => {
  const granted = ["managed-voice"] as const;
  const revoked = granted.filter((id) => id !== "managed-voice");
  expect(isProviderAllowedByConsentPolicy(true, granted, "managed-voice")).toBe(true);
  expect(isProviderAllowedByConsentPolicy(true, revoked, "managed-voice")).toBe(false);
  expect(isProviderAllowedByConsentPolicy(false, revoked, "managed-voice")).toBe(true);
});
