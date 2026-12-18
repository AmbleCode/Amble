import { expect, test } from "vitest";
import { startSampler } from "./sampler.js";
import { availableFromVmStat } from "./vm-stat.js";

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
