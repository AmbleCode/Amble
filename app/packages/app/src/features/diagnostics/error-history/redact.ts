import {
  redactAppDiagnosticReport,
  formatDiagnosticSection,
} from "@/diagnostics/app-diagnostic-report";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { stripSecretsFromText } from "./sanitize";
import type { DeviceErrorEntry } from "./types";

function defaultHosts() {
  try {
    return getHostRuntimeStore().getHosts();
  } catch {
    return [];
  }
}

export function redactErrorHistoryText(text: string, redactedHosts = defaultHosts()): string {
  return stripSecretsFromText(redactAppDiagnosticReport(stripSecretsFromText(text), redactedHosts));
}

export function redactDeviceErrorEntry(
  entry: DeviceErrorEntry,
  redactedHosts = defaultHosts(),
): DeviceErrorEntry {
  const context: Record<string, string> = {};
  for (const [key, value] of Object.entries(entry.context)) {
    context[key] = redactErrorHistoryText(value, redactedHosts);
  }
  return {
    ...entry,
    deviceLabel: redactErrorHistoryText(entry.deviceLabel, redactedHosts),
    userMessage: redactErrorHistoryText(entry.userMessage, redactedHosts),
    context,
  };
}

export function formatErrorHistoryReport(
  entries: DeviceErrorEntry[],
  redactedHosts = defaultHosts(),
): string {
  const lines = entries.map((entry) => {
    const redacted = redactDeviceErrorEntry(entry, redactedHosts);
    const details = [
      `at=${redacted.at}`,
      `device=${redacted.deviceId}`,
      `kind=${redacted.deviceKind}`,
      `code=${redacted.code}`,
      `severity=${redacted.severity}`,
      `state=${redacted.resolutionState}`,
      redacted.projectId ? `project=${redacted.projectId}` : null,
      redacted.sessionId ? `session=${redacted.sessionId}` : null,
    ]
      .filter(Boolean)
      .join(" ");
    return formatDiagnosticSection("Error entry", [
      { label: "details", value: details },
      { label: "message", value: redacted.userMessage },
      { label: "device label", value: redacted.deviceLabel },
    ]);
  });
  return redactErrorHistoryText(lines.join("\n\n"), redactedHosts);
}
