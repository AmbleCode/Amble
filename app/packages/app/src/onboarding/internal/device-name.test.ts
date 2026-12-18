import { describe, expect, it } from "vitest";
import { DEVICE_NAME_MAX_LENGTH, normalizeDeviceName } from "./device-name";

describe("normalizeDeviceName", () => {
  it("turns control characters and runs of whitespace into single spaces", () => {
    expect(normalizeDeviceName("  Studio\u0000\tMac\r\n  mini\u007f ")).toBe("Studio Mac mini");
  });

  it("leaves nothing for a name with no visible characters", () => {
    expect(normalizeDeviceName(" \t\u0001 ")).toBe("");
  });

  it("caps the name at the host's limit", () => {
    expect(normalizeDeviceName("a".repeat(DEVICE_NAME_MAX_LENGTH + 5))).toHaveLength(80);
  });
});
