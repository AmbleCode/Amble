import type { CloudProjectSyncReport } from "@getpaseo/protocol/cloud-workspace-checkpoints";

export interface CloudProjectSyncLabel {
  title: string;
  hint: string | null;
  attention: boolean;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function skippedHint(report: CloudProjectSyncReport): string | null {
  const { total, secret } = report.notSynced;
  if (!total) return null;
  const secrets = secret ? `, including ${plural(secret, "secret or password file")}` : "";
  return `${plural(total, "file")} left out${secrets}`;
}

/**
 * Shown text for a host sync report. Only the host's states are shown, and "Up to
 * date" needs the host's verified receipt. A missing report reads as unavailable.
 */
export function cloudProjectSyncLabel(
  report: CloudProjectSyncReport | null,
  formatTime: (iso: string) => string = (iso) => new Date(iso).toLocaleString(),
): CloudProjectSyncLabel {
  if (!report) return { title: "Can't check right now", hint: null, attention: false };
  const skipped = skippedHint(report);
  switch (report.state) {
    case "off":
      return { title: "Not kept in the cloud", hint: null, attention: false };
    case "starting":
      return { title: "Starting…", hint: skipped, attention: false };
    case "syncing":
      return { title: "Syncing…", hint: skipped, attention: false };
    case "up_to_date":
      if (!report.lastVerifiedSync)
        return report.syncedFiles === 0
          ? { title: "No files to copy", hint: skipped, attention: false }
          : { title: "Can't check right now", hint: null, attention: false };
      return {
        title: `Up to date · ${formatTime(report.lastVerifiedSync.syncedAt)}`,
        hint: skipped,
        attention: false,
      };
    case "paused":
      return {
        title: report.code === "CLOUD_WORKSPACE_QUOTA" ? "Paused: over limit" : "Paused",
        hint: report.code ? `${skipped ? `${skipped} · ` : ""}${report.code}` : skipped,
        attention: true,
      };
    case "over_limit":
      return {
        title: `Too large to copy: ${plural(report.notSynced.total, "file")} skipped`,
        hint: report.code,
        attention: true,
      };
    case "conflicts":
      return {
        title: `${plural(report.conflicts.length, "change")} need${report.conflicts.length === 1 ? "s" : ""} your review`,
        hint: "Local edits were kept.",
        attention: true,
      };
    default:
      return { title: "Can't check right now", hint: report.code, attention: false };
  }
}
