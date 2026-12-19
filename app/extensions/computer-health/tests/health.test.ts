import { expect, test } from "vitest";
import { diskPercent, sumDisks } from "../client/disks";
import { formatBytes, formatPercent } from "../client/format";
import { startSampler } from "../server/sampler";
import { availableFromVmStat } from "../server/vm-stat";

test("reads this computer's memory and CPU within range", () => {
  const sampler = startSampler();
  try {
    const stats = sampler.read();
    expect(stats.memory.totalBytes).toBeGreaterThan(0);
    expect(stats.memory.usedBytes).toBeGreaterThan(0);
    expect(stats.memory.usedBytes).toBeLessThanOrEqual(stats.memory.totalBytes);
    expect(stats.current.cpuPercent).toBeGreaterThanOrEqual(0);
    expect(stats.current.cpuPercent).toBeLessThanOrEqual(100);
  } finally {
    sampler.stop();
  }
});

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

test("macOS available memory comes from vm_stat", () => {
  const output = [
    "Mach Virtual Memory Statistics: (page size of 16384 bytes)",
    "Pages free:                               100.",
    "Pages active:                             999.",
    "Pages inactive:                           200.",
    "Pages speculative:                         50.",
  ].join("\n");
  expect(availableFromVmStat(output)).toBe(350 * 16384);
  expect(availableFromVmStat("unexpected")).toBeNull();
});

test("formats sizes and percentages", () => {
  expect(formatBytes(1536)).toBe("1.5 KB");
  expect(formatPercent(0.4)).toBe("0.4%");
  expect(formatPercent(37.4)).toBe("37%");
  expect(formatPercent(140)).toBe("100%");
});
