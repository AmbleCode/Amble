import type { ContentScanner, ScanFinding, ScanOutcome, ScanSeverity } from "./contracts.js";

const RANK: Record<ScanSeverity, number> = { none: 0, review: 1, "block-recommended": 2 };

/**
 * Scan every file of a package. A missing scanner, a thrown scanner or a malformed report is
 * "unscanned": callers must never treat that as clean.
 */
export async function scanSkillFiles(
  scanner: ContentScanner | undefined,
  files: readonly { path: string; content: string }[],
): Promise<ScanOutcome> {
  if (!scanner) return { status: "unscanned", severity: "none", findings: [] };
  const findings: ScanFinding[] = [];
  let severity: ScanSeverity = "none";
  try {
    for (const file of files) {
      const report = await scanner(file.content, { source: "skill", path: file.path });
      if (!report || !Array.isArray(report.findings) || !(report.severity in RANK))
        return { status: "unscanned", severity: "none", findings: [] };
      for (const finding of report.findings.slice(0, 50))
        findings.push({ ...finding, path: file.path });
      if (RANK[report.severity] > RANK[severity]) severity = report.severity;
    }
  } catch {
    return { status: "unscanned", severity: "none", findings: [] };
  }
  return { status: "scanned", severity, findings: findings.slice(0, 200) };
}

/** True only for a completed scan with no findings that recommend blocking or review. */
export const scanIsClean = (scan: ScanOutcome) =>
  scan.status === "scanned" && scan.severity === "none";

/**
 * Review an install candidate (Marketplace/hub) before anything is written. The findings are
 * shown to the owner; `installable` is false for unscanned or block-recommended candidates
 * unless the owner explicitly acknowledged them.
 */
export async function reviewInstallCandidate(
  scanner: ContentScanner | undefined,
  files: readonly { path: string; content: string }[],
  acknowledged = false,
): Promise<{ scan: ScanOutcome; installable: boolean; requiresAcknowledgement: boolean }> {
  const scan = await scanSkillFiles(scanner, files);
  const requiresAcknowledgement = scan.status !== "scanned" || scan.severity !== "none";
  return {
    scan,
    requiresAcknowledgement,
    installable: !requiresAcknowledgement || acknowledged,
  };
}
