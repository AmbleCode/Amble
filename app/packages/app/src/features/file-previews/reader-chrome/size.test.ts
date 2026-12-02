import { describe, expect, it } from "vitest";
import { formatReaderSize } from "./size";

describe("formatReaderSize", () => {
  it("matches the file bar's units and rounding", () => {
    expect(formatReaderSize(0)).toBe("0 B");
    expect(formatReaderSize(217)).toBe("217 B");
    expect(formatReaderSize(1023)).toBe("1023 B");
    expect(formatReaderSize(3792)).toBe("3.7 KB");
    expect(formatReaderSize(59915)).toBe("58.5 KB");
    expect(formatReaderSize(2 * 1024 * 1024)).toBe("2.0 MB");
  });

  it("returns nothing for invalid sizes", () => {
    expect(formatReaderSize(-1)).toBe("");
    expect(formatReaderSize(Number.NaN)).toBe("");
  });
});
