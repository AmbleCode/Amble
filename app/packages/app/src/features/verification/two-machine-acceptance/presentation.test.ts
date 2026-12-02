import { expect, test } from "vitest";
import ambleVersion from "../../../../amble-version.json";
import { buildTwoMachinePreflight, recordTwoMachineCheck, type MachinePreflight } from "./model";
import {
  machineNextSteps,
  machineRows,
  mergeReadinessReport,
  readinessChecks,
} from "./presentation";

const mac: MachinePreflight = {
  alias: "A",
  online: true,
  version: ambleVersion.version,
  platform: "macos",
  route: "directTcp",
  workspaceCount: 1,
  availableProviderCount: 1,
  desktopAdvertised: true,
  remoteModelsAdvertised: true,
};

test("readiness totals exclude live and operator checks", () => {
  const report = buildTwoMachinePreflight({
    recordedAt: "2026-09-30T12:00:00Z",
    machines: [mac, { ...mac, alias: "B", platform: "windows" }],
  });
  expect(readinessChecks(report)).toHaveLength(9);
  expect(readinessChecks(report).every((check) => check.status === "pass")).toBe(true);
  expect(report.checks.some((check) => check.status === "not-run")).toBe(true);
  expect(machineNextSteps(mac)).toEqual([]);
});

test("unavailable reads have different recovery from empty lists", () => {
  expect(machineNextSteps({ ...mac, workspaceCount: null, availableProviderCount: null })).toEqual([
    "Could not read workspaces. Check project access and try again.",
    "Could not read providers. Check the connection and try again.",
  ]);
  expect(machineNextSteps({ ...mac, workspaceCount: 0, availableProviderCount: 0 })).toEqual([
    "Add an approved workspace on this computer for live checks.",
    "Set up an available AI provider on this computer for live checks.",
  ]);
});

test("offline hosts do not appear ready from retained metadata", () => {
  const offline = { ...mac, online: false };
  expect(machineRows(offline).every((row) => !row.pass)).toBe(true);
  expect(machineNextSteps(offline)).toHaveLength(1);
  expect(machineNextSteps(offline)[0]).toContain("Reconnect");
});

test("refresh preserves recorded evidence while updating readiness and unrun capabilities", () => {
  const previous = recordTwoMachineCheck(
    buildTwoMachinePreflight({
      recordedAt: "2026-09-30T12:00:00Z",
      machines: [
        { ...mac, hostId: "mac" },
        { ...mac, alias: "B", hostId: "windows", platform: "windows" },
      ],
    }),
    {
      id: "pairing-A-to-B",
      status: "pass",
      code: "OPERATOR_ATTESTED_PASS",
      recordedAt: "2026-09-30T12:01:00Z",
      evidenceRef: "QA-EXAMPLE-1",
    },
  );
  const fresh = buildTwoMachinePreflight({
    recordedAt: "2026-09-30T12:02:00Z",
    machines: [
      { ...mac, hostId: "mac", availableProviderCount: 0 },
      { ...mac, alias: "B", hostId: "windows", platform: "windows", desktopAdvertised: false },
    ],
  });
  const merged = mergeReadinessReport(previous, fresh);
  expect(merged.checks.find((check) => check.id === "pairing-A-to-B")).toMatchObject({
    status: "pass",
    evidenceRef: "QA-EXAMPLE-1",
  });
  expect(merged.checks.find((check) => check.id === "providers-A")?.status).toBe("blocked");
  expect(merged.checks.find((check) => check.id === "desktop-A-to-B")?.status).toBe(
    "not-supported",
  );
  expect(merged.attempts).toEqual(previous.attempts);
  expect(
    mergeReadinessReport(previous, {
      ...fresh,
      machines: [{ ...fresh.machines[0], hostId: "other" }, fresh.machines[1]],
    }),
  ).toMatchObject({ attempts: [] });
});
