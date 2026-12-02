// Amble-owned bounded reporting for declarative worktree preparation.
// This formatter is intentionally narrower than the bootstrap report: it exposes
// counts and reason codes for skipped/failed entries, never warning messages,
// file contents, native errors or absolute source paths.

import { hasControlCharacter } from "./paths.js";
import type { WorktreeBootstrapReport } from "./types.js";

const MAX_SUMMARY_CHARS = 12_000;
const MAX_ISSUES = 50;
const MAX_WARNINGS = 20;
const MAX_PATH_CHARS = 512;
const TRUNCATION_MARKER = "\n...<summary truncated>";
const PATH_OMITTED = "<path omitted>";
const SAFE_CODE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

function safeRelativePath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  if (candidate.length === 0 || candidate.length > MAX_PATH_CHARS) return null;
  if (hasControlCharacter(candidate)) return null;

  const normalized = candidate.replace(/\\/g, "/");
  if (/^(?:[A-Za-z]:|\/|\/\/)/.test(normalized)) return null;
  if (normalized.startsWith("!")) return null;

  const segments = normalized.split("/");
  if (
    segments.some(
      (segment) =>
        segment.length === 0 ||
        segment === "." ||
        segment === ".." ||
        segment.includes(":") ||
        segment.toLowerCase() === ".git",
    )
  ) {
    return null;
  }

  return segments.join("/");
}

function safeCode(value: unknown, fallback: string): string {
  return typeof value === "string" && SAFE_CODE_PATTERN.test(value) ? value : fallback;
}

function shareModeTag(mode: string | undefined): string {
  if (mode === "copy") return "share/copy";
  if (mode === "link") return "share/link";
  return "share/unknown";
}

function formatIssue(entry: {
  path: string;
  operation: string;
  status: string;
  reason?: string;
  mode?: string;
}): string {
  const path = safeRelativePath(entry.path) ?? PATH_OMITTED;
  const reason = safeCode(entry.reason, "unknown_reason");
  const tag = entry.operation === "share" ? shareModeTag(entry.mode) : "copy";
  return `- ${entry.status} [${tag}] ${path}: ${reason}`;
}

function formatWarning(warning: { code: string; path?: string }): string {
  const code = safeCode(warning.code, "unknown_warning");
  if (warning.path === undefined) return `- ${code}`;
  const path = safeRelativePath(warning.path);
  return path === null ? `- ${code}: ${PATH_OMITTED}` : `- ${code}: ${path}`;
}

function boundSummary(text: string): string {
  if (text.length <= MAX_SUMMARY_CHARS) return text;
  const available = MAX_SUMMARY_CHARS - TRUNCATION_MARKER.length;
  let head = text.slice(0, available);
  // Do not leave half of a surrogate pair at the cut.
  if (/[\uD800-\uDBFF]$/.test(head)) head = head.slice(0, -1);
  return `${head}${TRUNCATION_MARKER}`;
}

/**
 * Render a human-readable preparation summary, or "" when there is nothing to
 * report. Counts always reflect the actual entries. Only skipped/failed entries
 * are listed (capped at 50); warnings expose codes only (capped at 20). The
 * wording describes preparation, never that setup commands completed.
 */
export function formatWorktreeBootstrapReport(report: WorktreeBootstrapReport): string {
  const entries = Array.isArray(report?.entries) ? report.entries : [];
  const warnings = Array.isArray(report?.warnings) ? report.warnings : [];
  if (entries.length === 0 && warnings.length === 0) return "";

  const counts = { copied: 0, linked: 0, skipped: 0, failed: 0 };
  const issues: string[] = [];
  for (const entry of entries) {
    if (
      entry.status === "copied" ||
      entry.status === "linked" ||
      entry.status === "skipped" ||
      entry.status === "failed"
    ) {
      counts[entry.status] += 1;
    }
    if (entry.status === "skipped" || entry.status === "failed") {
      issues.push(formatIssue(entry));
    }
  }

  const warningCodes = warnings.map(formatWarning);
  const lines = [
    "Worktree preparation",
    `copied=${counts.copied} linked=${counts.linked} ` +
      `skipped=${counts.skipped} failed=${counts.failed}`,
  ];

  if (issues.length > 0) {
    lines.push(
      `skipped/failed entries (showing ${Math.min(issues.length, MAX_ISSUES)} of ` +
        `${issues.length}):`,
    );
    lines.push(...issues.slice(0, MAX_ISSUES));
  }
  if (warningCodes.length > 0) {
    lines.push(
      `warnings (showing ${Math.min(warningCodes.length, MAX_WARNINGS)} of ` +
        `${warningCodes.length}):`,
    );
    lines.push(...warningCodes.slice(0, MAX_WARNINGS));
  }

  return boundSummary(lines.join("\n"));
}
