/**
 * Copy for the startup repair result. The technical block is a diagnostic dump, not
 * prose: it stays in machine form so a report stays usable, and it never carries file
 * contents — only paths, codes and endpoint states.
 */
import { hideProductCodes } from "@getpaseo/protocol/visible-text";
import { i18n } from "@/i18n/i18next";
import type { DesktopStartupFileRepairCode } from "@/desktop/daemon/desktop-daemon";
import type { StartupRepairReport } from "./model";

export type StartupRepairTone = "success" | "warning" | "error";

export interface StartupRepairPresentation {
  tone: StartupRepairTone;
  title: string;
  detail: string | null;
  prerequisite: string | null;
  technical: string | null;
}

type RepairCode = DesktopStartupFileRepairCode;

const BLOCKED_RESULT_KEYS: Record<RepairCode, string> = {
  REPAIRED: "startup.repair.results.started.repaired",
  NOT_NEEDED_NO_FILE: "startup.repair.results.started.filesValid",
  NOT_NEEDED_EMPTY: "startup.repair.results.started.filesValid",
  NOT_NEEDED_VALID: "startup.repair.results.started.filesValid",
  BLOCKED_START_IN_FLIGHT: "startup.repair.results.blocked.startInFlight",
  BLOCKED_OWNER_RUNNING: "startup.repair.results.blocked.ownerRunning",
  BLOCKED_OWNER_UNVERIFIED: "startup.repair.results.blocked.ownerUnverified",
  BLOCKED_FILE_CHANGED: "startup.repair.results.blocked.fileChanged",
  BLOCKED_UNSUPPORTED_FILE: "startup.repair.results.blocked.unsupportedFile",
  FAILED_READ: "startup.repair.results.blocked.readFailed",
  FAILED_REPLACE: "startup.repair.results.blocked.replaceFailed",
};

const PREREQUISITE_KEYS: Partial<Record<RepairCode, string>> = {
  BLOCKED_OWNER_RUNNING: "startup.repair.prerequisites.stopHost",
  BLOCKED_OWNER_UNVERIFIED: "startup.repair.prerequisites.confirmNoHost",
  BLOCKED_FILE_CHANGED: "startup.repair.prerequisites.retryRepair",
  BLOCKED_UNSUPPORTED_FILE: "startup.repair.prerequisites.inspectFile",
  FAILED_READ: "startup.repair.prerequisites.permissions",
  FAILED_REPLACE: "startup.repair.prerequisites.permissions",
};

const WARNING_CODES = new Set<RepairCode>([
  "BLOCKED_START_IN_FLIGHT",
  "BLOCKED_OWNER_RUNNING",
  "BLOCKED_OWNER_UNVERIFIED",
  "BLOCKED_FILE_CHANGED",
]);

function resultTitle(report: StartupRepairReport): string {
  if (report.status === "unavailable") return i18n.t("startup.repair.results.unavailable");
  const { code } = report.repair;
  if (report.status === "blocked") return i18n.t(BLOCKED_RESULT_KEYS[code]);
  const outcome = code === "REPAIRED" ? "repaired" : "filesValid";
  return i18n.t(
    `startup.repair.results.${report.status === "started" ? "started" : "notStarted"}.${outcome}`,
  );
}

function resultTone(report: StartupRepairReport): StartupRepairTone {
  if (report.status === "started") return "success";
  if (report.status === "unavailable") return "error";
  if (report.status === "not-started") return "warning";
  return WARNING_CODES.has(report.repair.code) ? "warning" : "error";
}

function technicalDetail(report: StartupRepairReport): string | null {
  if (report.status === "unavailable") {
    const lines = [`repair=unavailable reason=${report.reason}`];
    if (report.error) lines.push(`error=${hideProductCodes(report.error)}`);
    return lines.join("\n");
  }
  const repair = report.repair;
  const lines = [`repair=${repair.code}`];
  if (repair.file) lines.push(`file=${repair.file}`);
  if (repair.backupPath) lines.push(`backup=${repair.backupPath}`);
  if (repair.sizeBytes !== null) lines.push(`bytes=${repair.sizeBytes}`);
  if (repair.corruption) lines.push(`damage=${repair.corruption}`);
  const reason = repair.ownership.reason ? `/${repair.ownership.reason}` : "";
  lines.push(`ownership=${repair.ownership.evidence}${reason}`);
  if (repair.ownership.pid !== null) lines.push(`ownerPid=${repair.ownership.pid}`);
  for (const probe of repair.ownership.probes) lines.push(`probe=${probe.listen} ${probe.state}`);
  if (repair.error) lines.push(`detail=${hideProductCodes(repair.error)}`);
  if (report.status === "not-started" && report.error)
    lines.push(`startError=${hideProductCodes(report.error)}`);
  return lines.join("\n");
}

export function getStartupRepairPresentation(
  report: StartupRepairReport,
): StartupRepairPresentation {
  const repair = report.status === "unavailable" ? null : report.repair;
  const backupPath = repair?.backupPath ?? null;
  const prerequisiteKey = repair ? PREREQUISITE_KEYS[repair.code] : undefined;
  return {
    tone: resultTone(report),
    title: resultTitle(report),
    detail: backupPath ? i18n.t("startup.repair.backupKept", { path: backupPath }) : null,
    prerequisite: prerequisiteKey ? i18n.t(prerequisiteKey) : null,
    technical: technicalDetail(report),
  };
}
