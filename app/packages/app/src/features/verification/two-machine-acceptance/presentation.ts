import { TARGET_VERSION, type MachinePreflight, type TwoMachineReport } from "./model";

export function readinessChecks(report: TwoMachineReport) {
  return report.checks.filter(
    (check) =>
      /^(version|route|workspace|providers)-[AB]$/u.test(check.id) ||
      check.id === "macos-windows-pair",
  );
}

export function machineRows(machine: MachinePreflight) {
  const routes = {
    directTcp: "Local network",
    directSocket: "Local socket",
    directPipe: "Local pipe",
    remoteSsh: "SSH",
    relay: "Relay",
    unknown: "Route unavailable",
  };
  return [
    {
      label: "Amble version",
      value: machine.version ?? "Unavailable",
      pass: machine.online && machine.version === TARGET_VERSION,
    },
    {
      label: "Connection",
      value: machine.online ? routes[machine.route] : "Offline or changed",
      pass: machine.online && machine.route !== "unknown",
    },
    {
      label: "Workspaces",
      value: machine.workspaceCount === null ? "Could not check" : String(machine.workspaceCount),
      pass: machine.online && (machine.workspaceCount ?? 0) > 0,
    },
    {
      label: "Available providers",
      value:
        machine.availableProviderCount === null
          ? "Could not check"
          : String(machine.availableProviderCount),
      pass: machine.online && (machine.availableProviderCount ?? 0) > 0,
    },
  ];
}

export function machineNextSteps(machine: MachinePreflight): string[] {
  if (!machine.online)
    return [
      "Reconnect this computer, then check again. A connection may have changed during the check.",
    ];
  const steps: string[] = [];
  if (machine.version !== TARGET_VERSION)
    steps.push(`Install Amble ${TARGET_VERSION} on this computer, then check again.`);
  if (machine.route === "unknown")
    steps.push("Reconnect to this computer so Amble can verify its connection route.");
  if (machine.workspaceCount === null)
    steps.push("Could not read workspaces. Check project access and try again.");
  else if (machine.workspaceCount === 0)
    steps.push("Add an approved workspace on this computer for live checks.");
  if (machine.availableProviderCount === null)
    steps.push("Could not read providers. Check the connection and try again.");
  else if (machine.availableProviderCount === 0)
    steps.push("Set up an available AI provider on this computer for live checks.");
  return steps;
}

interface Badge {
  label: string;
  variant: "muted" | "success" | "warning";
}
export function machineBadge(machine: MachinePreflight | undefined, running: boolean): Badge {
  if (!machine) return { label: running ? "Checking…" : "Choose computer", variant: "muted" };
  if (!machine.online) return { label: "Unavailable", variant: "warning" };
  if (machineRows(machine).every((row) => row.pass)) return { label: "Ready", variant: "success" };
  return { label: "Needs attention", variant: "warning" };
}

export function readinessSummary(input: {
  running: boolean;
  validPair: boolean;
  stopped: boolean;
  completed: number;
  report: TwoMachineReport | null;
}): { title: string; detail: string; badge: Badge } {
  if (input.running)
    return {
      title: "Checking your computers…",
      detail: "Checking versions, connections, workspaces and providers automatically.",
      badge: { label: `${input.completed} of 2 checked`, variant: "muted" },
    };
  if (!input.validPair)
    return {
      title: "Choose two computers",
      detail: "Select two saved computers. The check starts automatically.",
      badge: { label: "Waiting", variant: "muted" },
    };
  if (input.stopped)
    return {
      title: "Check stopped",
      detail: "Use Check again to retry the automatic readiness check.",
      badge: { label: "Stopped", variant: "muted" },
    };
  if (!input.report)
    return {
      title: "Check unavailable",
      detail: "Use Check again to retry the automatic readiness check.",
      badge: { label: "Waiting", variant: "muted" },
    };
  const checks = readinessChecks(input.report);
  const passed = checks.filter((check) => check.status === "pass").length;
  if (passed === checks.length)
    return {
      title: "Ready for live checks",
      detail:
        "Both computers meet the readiness requirements. Live tests are available in Advanced checks.",
      badge: { label: `${passed} of ${checks.length} passed`, variant: "success" },
    };
  return {
    title: "Needs attention",
    detail: "Review the blocked items below, then check again.",
    badge: { label: `${passed} of ${checks.length} passed`, variant: "warning" },
  };
}

export function mergeReadinessReport(
  previous: TwoMachineReport | null,
  fresh: TwoMachineReport,
): TwoMachineReport {
  if (
    !previous ||
    previous.machines.some((machine, index) => machine.hostId !== fresh.machines[index].hostId)
  )
    return fresh;
  const automaticIds = new Set(readinessChecks(fresh).map((check) => check.id));
  const keepIdentity = (machine: MachinePreflight, index: number): MachinePreflight => ({
    ...machine,
    architecture: previous.machines[index].architecture,
    artifactSha256: previous.machines[index].artifactSha256,
  });
  return {
    ...fresh,
    reportId: previous.reportId,
    attempts: previous.attempts,
    machines: fresh.machines.map(keepIdentity) as TwoMachineReport["machines"],
    checks: fresh.checks.map((check) => {
      if (automaticIds.has(check.id)) return check;
      const saved = previous.checks.find((entry) => entry.id === check.id);
      return saved?.recordedAt ? saved : check;
    }),
  };
}
