import { describe, expect, it } from "vitest";
import { isListableLicense, isPermissiveLicense } from "./license.js";

describe("isPermissiveLicense", () => {
  it.each(["MIT", "Apache-2.0", "mit", "(MIT OR Apache-2.0)", "Apache-2.0 OR MIT"])(
    "allows %s",
    (license) => expect(isPermissiveLicense(license)).toBe(true),
  );
  it.each([
    undefined,
    null,
    "",
    "GPL-3.0",
    "AGPL-3.0-only",
    "MIT AND GPL-3.0",
    "MIT OR GPL-3.0",
    "UNLICENSED",
    "SEE LICENSE IN x",
  ])("refuses %s", (license) => expect(isPermissiveLicense(license)).toBe(false));
});

describe("isListableLicense", () => {
  it.each([undefined, null, "", "none", "UNLICENSED", "MIT", "Apache-2.0"])("lists %s", (license) =>
    expect(isListableLicense(license)).toBe(true),
  );
  it.each(["GPL-3.0", "AGPL-3.0-only", "MIT OR GPL-3.0", "Amble EULA"])("hides %s", (license) =>
    expect(isListableLicense(license)).toBe(false),
  );
});
