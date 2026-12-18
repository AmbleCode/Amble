import { expect, test } from "vitest";
import { diskPercent, sumDisks } from "./disks";
import { formatBytes, formatPercent } from "./format";

test("disk percent is the share of space a person can fill", () => {
  expect(diskPercent({ usedBytes: 75, availableBytes: 25 })).toBe(75);
  expect(diskPercent({ usedBytes: 0, availableBytes: 0 })).toBe(0);
  const disk = { mount: "/", device: "", fsType: "", totalBytes: 100 };
  expect(
    sumDisks([
      { ...disk, usedBytes: 90, availableBytes: 10 },
      { ...disk, usedBytes: 10, availableBytes: 90 },
    ]).percent,
  ).toBe(50);
});

test("formats sizes and percentages", () => {
  expect(formatBytes(1536)).toBe("1.5 KB");
  expect(formatPercent(0.4)).toBe("0.4%");
  expect(formatPercent(37.4)).toBe("37%");
  expect(formatPercent(140)).toBe("100%");
});
