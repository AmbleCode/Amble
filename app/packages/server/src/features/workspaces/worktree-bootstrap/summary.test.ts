import { describe, expect, it } from "vitest";
import { formatWorktreeBootstrapReport } from "./summary.js";
import type {
  WorktreeBootstrapEntryResult,
  WorktreeBootstrapReport,
  WorktreeBootstrapWarning,
} from "./types.js";

function report(input: {
  entries?: WorktreeBootstrapEntryResult[];
  warnings?: WorktreeBootstrapWarning[];
  counts?: WorktreeBootstrapReport["counts"];
  includePresent?: boolean;
  declaredEntries?: number;
}): WorktreeBootstrapReport {
  return {
    includeFile: {
      present: input.includePresent ?? (input.entries?.length ?? 0) > 0,
      declaredEntries: input.declaredEntries ?? input.entries?.length ?? 0,
    },
    entries: input.entries ?? [],
    warnings: input.warnings ?? [],
    counts: input.counts ?? { copied: 0, linked: 0, skipped: 0, failed: 0 },
  };
}

function entry(
  overrides: Partial<WorktreeBootstrapEntryResult> &
    Pick<WorktreeBootstrapEntryResult, "path" | "status"> & {
      reason?: WorktreeBootstrapEntryResult["reason"];
    },
): WorktreeBootstrapEntryResult {
  return { operation: "copy", ...overrides };
}

describe("formatWorktreeBootstrapReport", () => {
  it("returns an empty string when there is no preparation work", () => {
    expect(formatWorktreeBootstrapReport(report({}))).toBe("");
    expect(
      formatWorktreeBootstrapReport(report({ includePresent: true, declaredEntries: 0 })),
    ).toBe("");
  });

  it("reports truthful counts and only skipped/failed entries", () => {
    const text = formatWorktreeBootstrapReport(
      report({
        entries: [
          entry({ path: ".env", status: "copied" }),
          entry({
            path: "node_modules",
            operation: "share",
            status: "linked",
            mode: "link",
          }),
          entry({ path: ".env.local", status: "skipped", reason: "missing_source" }),
          entry({ path: ".vscode", status: "failed", reason: "copy_failed" }),
        ],
      }),
    );

    expect(text).toContain("copied=1 linked=1 skipped=1 failed=1");
    expect(text).toContain("- skipped [copy] .env.local: missing_source");
    expect(text).toContain("- failed [copy] .vscode: copy_failed");
    expect(text).not.toContain("- copied");
    expect(text).not.toContain("- linked");
  });

  it("distinguishes share link and copy modes and never claims setup completed", () => {
    const text = formatWorktreeBootstrapReport(
      report({
        entries: [
          entry({
            path: "node_modules",
            operation: "share",
            status: "skipped",
            reason: "link_failed",
            mode: "link",
          }),
          entry({
            path: "cache",
            operation: "share",
            status: "failed",
            reason: "copy_failed",
            mode: "copy",
          }),
        ],
      }),
    );

    expect(text).toContain("- skipped [share/link] node_modules: link_failed");
    expect(text).toContain("- failed [share/copy] cache: copy_failed");
    expect(text).not.toMatch(/setup (?:was )?completed|setup succeeded/i);
  });

  it("caps listed issues and warning codes while preserving true totals", () => {
    const entries = Array.from({ length: 120 }, (_, index) =>
      entry({
        path: `generated/file-${index}.env`,
        status: "skipped",
        reason: "not_ignored",
      }),
    );
    const warnings: WorktreeBootstrapWarning[] = Array.from({ length: 30 }, (_, index) => ({
      code: index % 2 === 0 ? "shared_directory_limit" : "include_entry_limit",
      message: `private warning message ${index}`,
    }));

    const text = formatWorktreeBootstrapReport(report({ entries, warnings }));

    expect(text).toContain("skipped=120");
    expect(text).toContain("showing 50 of 120");
    expect(text).toContain("showing 20 of 30");
    expect(text.match(/^- skipped \[copy\]/gm)).toHaveLength(50);
    expect(text.match(/^- (?:shared_directory_limit|include_entry_limit)$/gm)).toHaveLength(20);
    expect(text).not.toContain("private warning message");
    expect(text.length).toBeLessThanOrEqual(12_000);
  });

  it("omits absolute, parent, control and overlong paths", () => {
    const overlongPath = `${"nested/".repeat(80)}secret.env`;
    const text = formatWorktreeBootstrapReport(
      report({
        entries: [
          entry({ path: "C:\\secret\\.env", status: "skipped", reason: "missing_source" }),
          entry({ path: "/etc/passwd", status: "skipped", reason: "missing_source" }),
          entry({ path: "../../escape.env", status: "skipped", reason: "missing_source" }),
          entry({ path: "bad\u0000name.env", status: "skipped", reason: "missing_source" }),
          entry({ path: overlongPath, status: "skipped", reason: "missing_source" }),
        ],
      }),
    );

    expect(text).not.toContain("C:\\secret");
    expect(text).not.toContain("/etc/passwd");
    expect(text).not.toContain("../../escape.env");
    expect(text).not.toContain("bad");
    expect(text).not.toContain(overlongPath);
    expect(text.match(/<path omitted>/g)).toHaveLength(5);
    expect(text).toContain("missing_source");
  });

  it("never includes warning messages or private native errors", () => {
    const text = formatWorktreeBootstrapReport(
      report({
        warnings: [
          {
            code: "bootstrap_failed",
            path: "C:\\Users\\private\\repo",
            message: "SECRET_TOKEN=do-not-print",
          },
        ],
      }),
    );

    expect(text).toContain("bootstrap_failed: <path omitted>");
    expect(text).not.toContain("SECRET_TOKEN");
    expect(text).not.toContain("C:\\Users");
  });

  it("sanitizes arbitrary reason and warning code text", () => {
    const text = formatWorktreeBootstrapReport(
      report({
        entries: [
          entry({
            path: ".env",
            status: "skipped",
            reason: "SECRET reason\nwith newline" as WorktreeBootstrapEntryResult["reason"],
          }),
        ],
        warnings: [{ code: "SECRET warning code", message: "SECRET" } as WorktreeBootstrapWarning],
      }),
    );

    expect(text).toContain("unknown_reason");
    expect(text).toContain("unknown_warning");
    expect(text).not.toContain("SECRET");
  });

  it("computes counts from entries rather than trusting a stale counts object", () => {
    const text = formatWorktreeBootstrapReport(
      report({
        entries: [entry({ path: ".env", status: "copied" })],
        counts: { copied: 99, linked: 99, skipped: 99, failed: 99 },
      }),
    );

    expect(text).toContain("copied=1 linked=0 skipped=0 failed=0");
    expect(text).not.toContain("copied=99");
  });

  it("bounds the whole summary with a marker for long safe paths", () => {
    const entries = Array.from({ length: 50 }, (_, index) =>
      entry({
        path: `${"a".repeat(300)}/file-${index}.env`,
        status: "skipped",
        reason: "not_ignored",
      }),
    );
    const text = formatWorktreeBootstrapReport(report({ entries }));

    expect(text.length).toBeLessThanOrEqual(12_000);
    expect(text.endsWith("\n...<summary truncated>")).toBe(true);
    expect(text.startsWith("Worktree preparation\n")).toBe(true);
  });
});
