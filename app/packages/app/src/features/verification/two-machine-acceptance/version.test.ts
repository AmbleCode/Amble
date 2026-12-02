import { expect, test, vi } from "vitest";
import {
  buildTwoMachinePreflight,
  exportRedactedTwoMachineReport,
  type MachinePreflight,
} from "./model";
import { machineNextSteps, machineRows, readinessChecks } from "./presentation";

// A future build catches version literals even when today's metadata happens to match.
vi.mock("../../../../amble-version.json", () => ({ default: { version: "0.2.0" } }));

const mac: MachinePreflight = {
  alias: "A",
  online: true,
  version: "0.2.0",
  platform: "macos",
  route: "directTcp",
  workspaceCount: 1,
  availableProviderCount: 1,
  desktopAdvertised: true,
  remoteModelsAdvertised: true,
};

test("a release bump updates readiness, recovery and the exported target together", () => {
  const report = buildTwoMachinePreflight({
    recordedAt: "2026-10-05T12:00:00Z",
    machines: [mac, { ...mac, alias: "B", platform: "windows" }],
  });
  expect(readinessChecks(report).every((check) => check.status === "pass")).toBe(true);
  expect(machineRows(mac).every((row) => row.pass)).toBe(true);
  expect(machineNextSteps(mac)).toEqual([]);
  expect(JSON.parse(exportRedactedTwoMachineReport(report)).targetVersion).toBe("0.2.0");
  expect(machineNextSteps({ ...mac, version: "0.1.6" })).toEqual([
    "Install Amble 0.2.0 on this computer, then check again.",
  ]);
});
