import { describe, expect, it } from "vitest";
import { hexToHsv, hsvToHex } from "@/utils/color-hsv";

describe("hex and HSV", () => {
  it.each(["#000000", "#FFFFFF", "#FF0000", "#00FF00", "#0000FF", "#7048E8", "#1D2540", "#E9EDF7"])(
    "%s survives the round trip",
    (hex) => expect(hsvToHex(hexToHsv(hex))).toBe(hex),
  );

  it("reads hue, saturation and brightness", () => {
    expect(hexToHsv("#00FF00")).toEqual({ h: 120, s: 1, v: 1 });
    expect(hexToHsv("#808080").s).toBe(0);
  });

  it("treats 360 degrees as red", () => {
    expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe("#FF0000");
  });
});
