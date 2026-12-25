import { expect, test } from "vitest";
import { AMBLE_COMMUNITY_URL, AMBLE_WEBSITE_URL, withReferralCode } from "./support";

test("the canonical product link takes one encoded ref parameter", () => {
  expect(AMBLE_WEBSITE_URL).toBe("https://www.amblecode.com/");
  expect(withReferralCode(AMBLE_WEBSITE_URL, "AMBLE-AB2C3D")).toBe(
    "https://www.amblecode.com/?ref=AMBLE-AB2C3D",
  );
});

test("reserved characters in a code are percent-encoded", () => {
  expect(withReferralCode(AMBLE_WEBSITE_URL, "AMBLE AB&C")).toBe(
    "https://www.amblecode.com/?ref=AMBLE%20AB%26C",
  );
  expect(withReferralCode(AMBLE_WEBSITE_URL, "a+b/c?d")).toBe(
    "https://www.amblecode.com/?ref=a%2Bb%2Fc%3Fd",
  );
});

test("unreserved characters stay readable", () => {
  expect(withReferralCode(AMBLE_WEBSITE_URL, "AMBLE-AB2C3D_.!~*'()")).toBe(
    "https://www.amblecode.com/?ref=AMBLE-AB2C3D_.!~*'()",
  );
});

test.each([null, undefined, ""])("no usable code keeps the link unchanged (%s)", (code) => {
  expect(withReferralCode(AMBLE_WEBSITE_URL, code)).toBe(AMBLE_WEBSITE_URL);
});

test("the community link is Amble's permanent invite", () => {
  expect(AMBLE_COMMUNITY_URL).toBe("https://discord.gg/2DvqFBDa2V");
});
