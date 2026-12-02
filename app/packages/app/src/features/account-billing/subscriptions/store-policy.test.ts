import { expect, test } from "vitest";
import { nativeSubscriptionTermsUrl } from "./store-policy";

const apple = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
test("Android receives published Amble terms from a shared Apple-standard catalog", () => {
  expect(nativeSubscriptionTermsUrl("android", apple)).toBe(
    "https://www.amblecode.com/legal/eula.html",
  );
});
test("iOS retains Apple's standard agreement", () => {
  expect(nativeSubscriptionTermsUrl("ios", apple)).toBe(apple);
});
test("Android upgrades the legacy Amble text URL to the same agreement's HTML page", () => {
  expect(nativeSubscriptionTermsUrl("android", "https://www.amblecode.com/legal/eula.txt")).toBe(
    "https://www.amblecode.com/legal/eula.html",
  );
});
test("Android upgrades the previous host's text URL to the current HTML page", () => {
  expect(nativeSubscriptionTermsUrl("android", "https://www.lyrestudio.net/legal/eula.txt")).toBe(
    "https://www.amblecode.com/legal/eula.html",
  );
});
test("iOS retains an explicit configuration on the previous host", () => {
  const configured = "https://www.lyrestudio.net/legal/eula.txt";
  expect(nativeSubscriptionTermsUrl("ios", configured)).toBe(configured);
});
test("iOS retains its explicit legacy Amble policy configuration", () => {
  const configured = "https://www.amblecode.com/legal/eula.txt";
  expect(nativeSubscriptionTermsUrl("ios", configured)).toBe(configured);
});
test.each(["ios", "android"])("%s retains an explicitly configured Amble agreement", (platform) => {
  const configured = "https://www.lyrestudio.net/approved-subscription-terms.html";
  expect(nativeSubscriptionTermsUrl(platform, configured)).toBe(configured);
});

// Retain the Mac handoff's explicit platform and exact-URL cases.
test.each([
  ["android", apple, "https://www.amblecode.com/legal/eula.html"],
  [
    "android",
    "https://www.amblecode.com/legal/eula.txt",
    "https://www.amblecode.com/legal/eula.html",
  ],
  [
    "android",
    "https://www.amblecode.com/legal/eula.html",
    "https://www.amblecode.com/legal/eula.html",
  ],
  ["ios", apple, apple],
  ["ios", "https://www.amblecode.com/legal/eula.txt", "https://www.amblecode.com/legal/eula.txt"],
  ["ios", "https://www.amblecode.com/legal/eula.html", "https://www.amblecode.com/legal/eula.html"],
  ["web", apple, apple],
  ["web", "https://www.amblecode.com/legal/eula.txt", "https://www.amblecode.com/legal/eula.txt"],
  ["android", "https://www.amblecode.com/terms.html", "https://www.amblecode.com/terms.html"],
  ["android", `${apple}?explicit=1`, `${apple}?explicit=1`],
  [
    "android",
    "https://www.amblecode.com/legal/eula.txt?explicit=1",
    "https://www.amblecode.com/legal/eula.txt?explicit=1",
  ],
])("%s terms preserve configuration for %s", (platform, configured, expected) => {
  expect(nativeSubscriptionTermsUrl(platform, configured)).toBe(expected);
});
