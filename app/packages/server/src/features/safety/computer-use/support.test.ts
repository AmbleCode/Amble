import { describe, expect, it } from "vitest";
import { resolveComputerUseSupport } from "./support.js";

describe("computer-use OS eligibility", () => {
  it("allows Windows and Linux unconditionally", () => {
    expect(resolveComputerUseSupport({ platform: "win32" })).toEqual({ supported: true });
    expect(resolveComputerUseSupport({ platform: "linux" })).toEqual({ supported: true });
  });

  it("requires macOS 14, which is Darwin kernel 23", () => {
    expect(resolveComputerUseSupport({ platform: "darwin", release: "23.6.0" })).toEqual({
      supported: true,
    });
    expect(resolveComputerUseSupport({ platform: "darwin", release: "24.1.0" })).toEqual({
      supported: true,
    });
  });

  it("refuses macOS 13 and older with the required version", () => {
    expect(resolveComputerUseSupport({ platform: "darwin", release: "22.6.0" })).toEqual({
      supported: false,
      minimumMacosVersion: "14.0",
    });
  });

  it("fails closed when the kernel version cannot be parsed", () => {
    expect(resolveComputerUseSupport({ platform: "darwin", release: "" })).toEqual({
      supported: false,
      minimumMacosVersion: "14.0",
    });
  });
});
