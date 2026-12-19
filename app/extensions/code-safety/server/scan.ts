import { SECURITY_RULES, type SecurityRule } from "./patterns";

// Above this a match has poor signal and the scan slows the plugin down.
const MAX_SCAN_CHARS = 256 * 1024;

export interface FileChange {
  path: string;
  content: string;
}

interface ToolDetail {
  type?: unknown;
  filePath?: unknown;
  content?: unknown;
  newString?: unknown;
  unifiedDiff?: unknown;
}

function addedLines(diff: string): string {
  return diff
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .map((line) => line.slice(1))
    .join("\n");
}

/** The text a completed edit or write put into a file, or null for any other timeline item. */
export function fileChangeFrom(item: unknown): FileChange | null {
  if (typeof item !== "object" || item === null) return null;
  const call = item as { type?: unknown; status?: unknown; detail?: ToolDetail };
  if (call.type !== "tool_call" || call.status !== "completed" || !call.detail) return null;
  const detail = call.detail;
  if (typeof detail.filePath !== "string" || !detail.filePath) return null;
  let content: string | null = null;
  if (detail.type === "write") {
    content = typeof detail.content === "string" ? detail.content : "";
  } else if (detail.type === "edit") {
    if (typeof detail.newString === "string") content = detail.newString;
    else if (typeof detail.unifiedDiff === "string") content = addedLines(detail.unifiedDiff);
    else content = "";
  }
  return content === null ? null : { path: detail.filePath.replaceAll("\\", "/"), content };
}

function matches(rule: SecurityRule, change: FileChange): boolean {
  if (rule.pathCheck) return rule.pathCheck(change.path);
  if (rule.pathFilter && !rule.pathFilter(change.path)) return false;
  if (!change.content || change.content.length > MAX_SCAN_CHARS) return false;
  if (rule.substrings?.some((text) => change.content.includes(text))) return true;
  return rule.regex?.test(change.content) ?? false;
}

export function scan(change: FileChange): SecurityRule[] {
  return SECURITY_RULES.filter((rule) => matches(rule, change));
}
