import { expect, test } from "vitest";
import { platformRequiresThirdPartyAiConsent } from "./policy";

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
