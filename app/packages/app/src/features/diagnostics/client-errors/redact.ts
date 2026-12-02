import { redactAppDiagnosticReport } from "@/diagnostics/app-diagnostic-report";
import { getHostRuntimeStore } from "@/runtime/host-runtime";

/**
 * Removes saved host connection secrets and token-shaped values before a collected
 * error report leaves the client for an agent.
 */
export function redactClientErrorReport(report: string): string {
  return redactAppDiagnosticReport(report, getHostRuntimeStore().getHosts());
}
