import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  NativeReviewReportSchema,
  type NativeReviewReport,
  type NativeReviewSource,
} from "@getpaseo/protocol/provider-workbench";
import type { NativeReviewTarget } from "@getpaseo/protocol/native-review";

const object = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** Native review output is advisory. Only scoped, structured locations become actionable rows. */
export class NativeReviewFindings {
  private report: NativeReviewReport | undefined;
  constructor(private readonly cwd: string) {}
  begin(
    provider: "codex" | "claude",
    sessionId: string,
    target: NativeReviewTarget,
    source?: NativeReviewSource,
  ) {
    this.report = {
      version: 1,
      id: randomUUID(),
      sessionId,
      provider,
      target: structuredClone(target),
      ...(source ? { source: structuredClone(source) } : {}),
      startedAt: new Date().toISOString(),
      state: "running",
      findings: [],
    };
  }
  private relativePath(value: unknown): string | undefined {
    if (typeof value !== "string" || value.length > 4096) return;
    const paths = /^[a-z]:[\\/]/i.test(this.cwd) ? path.win32 : path.posix;
    const result = (paths.isAbsolute(value) ? paths.relative(this.cwd, value) : value).replaceAll(
      "\\",
      "/",
    );
    const valid = NativeReviewReportSchema.shape.findings.element.shape.path.safeParse(result);
    if (!valid.success) return;
    if (
      this.report?.source &&
      this.report.target.type !== "commit" &&
      !this.report.source.files.some((file) => file.path === result)
    )
      return;
    return result;
  }
  observeClaude(value: unknown, sessionId: string | null): boolean {
    const message = object(value);
    if (
      !this.report ||
      this.report.provider !== "claude" ||
      this.report.sessionId !== sessionId ||
      message?.session_id !== sessionId ||
      message.parent_tool_use_id ||
      message.type !== "assistant"
    )
      return false;
    const content = object(message.message)?.content;
    if (!Array.isArray(content) || content.length > 100) return false;
    let changed = false;
    for (const block of content) {
      const tool = object(block);
      if (tool?.type !== "tool_use" || tool.name !== "ReportFindings") continue;
      const findings = object(tool.input)?.findings;
      if (!Array.isArray(findings) || findings.length > 32) continue;
      const rows = this.claudeRows(findings, this.report.id);
      // Incomplete/escaped native reports never become a reassuring empty report.
      if (rows.length !== findings.length) continue;
      this.report = {
        ...this.report,
        state: "reported",
        completedAt: new Date().toISOString(),
        findings: rows,
      };
      changed = true;
    }
    return changed;
  }
  private claudeRows(findings: unknown[], reportId: string) {
    const rows: NativeReviewReport["findings"] = [];
    for (const raw of findings) {
      const item = object(raw),
        file = this.relativePath(item?.file);
      if (
        !item ||
        !file ||
        typeof item.summary !== "string" ||
        typeof item.failure_scenario !== "string"
      )
        continue;
      const parsed = NativeReviewReportSchema.shape.findings.element.safeParse({
        id: `${reportId}:${rows.length}`,
        path: file,
        line: item.line,
        summary: item.summary,
        detail: item.failure_scenario,
        severity: "unknown",
        category: item.category,
        outcome: item.outcome,
      });
      if (parsed.success) rows.push(parsed.data);
    }
    return rows;
  }
  observeCodex(text: unknown, sessionId: string): boolean {
    if (
      !this.report ||
      this.report.provider !== "codex" ||
      this.report.sessionId !== sessionId ||
      typeof text !== "string" ||
      text.length > 128_000
    )
      return false;
    const rows: NativeReviewReport["findings"] = [];
    // Codex's native final review is text. Recognize only its file/line finding format;
    // arbitrary prose remains in the canonical conversation without inferred findings.
    const sections = [
      ...text.matchAll(
        /(?:^|\n)(?:[-*]\s*)?\[P([0-3])\]\s+([^\n]+?)\s+[—–]\s+([^\n]+?):(\d+)(?:-(\d+))?\s*\n([\s\S]*?)(?=\n(?:[-*]\s*)?\[P[0-3]\]|$)/g,
      ),
    ];
    for (const section of sections.slice(0, 100)) {
      const file = this.relativePath(section[3].trim());
      if (!file) continue;
      const parsed = NativeReviewReportSchema.shape.findings.element.safeParse({
        id: `${this.report.id}:${rows.length}`,
        path: file,
        line: Number(section[4]),
        endLine: Number(section[5] ?? section[4]),
        summary: section[2].trim(),
        detail: section[6].trim(),
        severity: (["critical", "high", "medium", "low"] as const)[Number(section[1])],
      });
      if (parsed.success) rows.push(parsed.data);
    }
    this.report = {
      ...this.report,
      state: rows.length && rows.length === sections.length ? "reported" : "unstructured",
      completedAt: new Date().toISOString(),
      findings: rows,
    };
    return true;
  }
  finish(sessionId: string | null) {
    if (this.report?.sessionId !== sessionId || this.report.state !== "running") return false;
    this.report = { ...this.report, state: "unstructured", completedAt: new Date().toISOString() };
    return true;
  }
  snapshot(sessionId: string | null) {
    return this.report?.sessionId === sessionId ? structuredClone(this.report) : undefined;
  }
  clear() {
    this.report = undefined;
  }
}
