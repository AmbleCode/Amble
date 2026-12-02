import { expect, test } from "vitest";
import { LYRE_COMMUNITY_URL, LYRE_WEBSITE_URL, withReferralCode } from "./support";

test("the canonical product link takes one encoded ref parameter", () => {
  expect(LYRE_WEBSITE_URL).toBe("https://www.amblecode.com/");
  expect(withReferralCode(LYRE_WEBSITE_URL, "LYRE-AB2C3D")).toBe(
    "https://www.amblecode.com/?ref=LYRE-AB2C3D",
  );
});

test("reserved characters in a code are percent-encoded", () => {
  expect(withReferralCode(LYRE_WEBSITE_URL, "LYRE AB&C")).toBe(
    "https://www.amblecode.com/?ref=LYRE%20AB%26C",
  );
  expect(withReferralCode(LYRE_WEBSITE_URL, "a+b/c?d")).toBe(
    "https://www.amblecode.com/?ref=a%2Bb%2Fc%3Fd",
  );
});

test("unreserved characters stay readable", () => {
  expect(withReferralCode(LYRE_WEBSITE_URL, "LYRE-AB2C3D_.!~*'()")).toBe(
    "https://www.amblecode.com/?ref=LYRE-AB2C3D_.!~*'()",
  );
});

test.each([null, undefined, ""])("no usable code keeps the link unchanged (%s)", (code) => {
  expect(withReferralCode(LYRE_WEBSITE_URL, code)).toBe(LYRE_WEBSITE_URL);
});

test("the community link is Amble's permanent invite", () => {
  expect(LYRE_COMMUNITY_URL).toBe("https://discord.gg/2DvqFBDa2V");
});
