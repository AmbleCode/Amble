import { describe, expect, it } from "vitest";
import { buildFontSizeOptions } from "./font-size-options";

describe("buildFontSizeOptions", () => {
  it("offers every integer in the allowed range, labelled in px", () => {
    const options = buildFontSizeOptions(10, 13);
    expect(options.map((option) => option.id)).toEqual(["10", "11", "12", "13"]);
    expect(options.map((option) => option.label)).toEqual(["10 px", "11 px", "12 px", "13 px"]);
    expect(options.map((option) => option.value)).toEqual([10, 11, 12, 13]);
  });

  it("keeps the code size bounds reachable", () => {
    const options = buildFontSizeOptions(9, 22);
    expect(options).toHaveLength(14);
    expect(options[0]).toMatchObject({ id: "9", label: "9 px", value: 9 });
    expect(options.at(-1)).toMatchObject({ id: "22", label: "22 px", value: 22 });
  });

  it("tolerates a reversed range without dropping a value", () => {
    expect(buildFontSizeOptions(12, 10).map((option) => option.value)).toEqual([10, 11, 12]);
  });
});
