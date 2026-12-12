import type { UsageReportEntry } from "@getpaseo/protocol/messages";

/**
 * Whether two reports carry the same data. Key order and absent-versus-undefined do not count,
 * so a report read from a streamed update matches the same report in the final response.
 */
export function sameUsageReport(left: UsageReportEntry, right: UsageReportEntry): boolean {
  return sameJson(left, right);
}

function sameJson(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) =>
    sameJson(a[key], b[key]),
  );
}
