import {
  SafetyReportRequestSchema,
  SafetyReportResultSchema,
  type SafetyReportRequest,
  type SafetyReportResult,
  type SafetyReportPolicy,
} from "@getpaseo/protocol/safety-reporting";
import { isSafetyReportingEnabled, REPORT_POLICY_TTL_MS } from "./config";
export type ReportDraft = Omit<
  Extract<SafetyReportRequest, { action: "submit" }>,
  "action" | "requestId" | "policyVersion"
>;
export interface ReportTransport {
  request(input: SafetyReportRequest): Promise<SafetyReportResult>;
  close(): void;
}
export function createReportSender(
  transport: ReportTransport,
  newId: () => string,
  enabled = isSafetyReportingEnabled,
) {
  let attempt: { body: string; requestId: string } | null = null;
  let closed = false;
  let busy = false;
  let review: { policy: SafetyReportPolicy; at: number } | null = null;
  const requireEnabled = () => {
    if (!enabled()) {
      review = null;
      throw new Error("SAFETY_REPORT_SETUP_REQUIRED");
    }
    if (closed) throw new Error("SAFETY_REPORT_UNAVAILABLE");
  };
  return {
    close() {
      closed = true;
      transport.close();
      attempt = null;
      review = null;
    },
    async policy() {
      requireEnabled();
      review = null;
      const at = Date.now();
      const result = SafetyReportResultSchema.parse(await transport.request({ action: "policy" }));
      requireEnabled();
      if (closed || result.phase !== "policy") throw new Error("SAFETY_REPORT_UNAVAILABLE");
      if (Date.now() - at >= REPORT_POLICY_TTL_MS) throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
      review = { policy: result.policy, at };
      return result.policy;
    },
    async submit(draft: ReportDraft, policyVersion: string) {
      requireEnabled();
      if (closed || busy) throw new Error("SAFETY_REPORT_UNAVAILABLE");
      const body = JSON.stringify({ ...draft, policyVersion });
      if (attempt?.body !== body) attempt = { body, requestId: newId() };
      const parsed = SafetyReportRequestSchema.safeParse({
        ...draft,
        action: "submit",
        policyVersion,
        requestId: attempt.requestId,
      });
      if (
        !parsed.success ||
        new TextEncoder().encode(JSON.stringify(parsed.data)).byteLength > 16384
      )
        throw new Error("SAFETY_REPORT_INVALID");
      busy = true;
      try {
        const reviewed = review;
        review = null;
        if (
          !reviewed ||
          reviewed.policy.version !== policyVersion ||
          Date.now() < reviewed.at ||
          Date.now() - reviewed.at >= REPORT_POLICY_TTL_MS
        )
          throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
        review = reviewed;
        // Never authorize a body from a cached enabled policy. Reconfirm without
        // report content on every attempt, including an explicit retry.
        const at = Date.now();
        const fresh = SafetyReportResultSchema.parse(await transport.request({ action: "policy" }));
        requireEnabled();
        if (
          fresh.phase !== "policy" ||
          JSON.stringify(fresh.policy) !== JSON.stringify(reviewed.policy) ||
          Date.now() - at >= REPORT_POLICY_TTL_MS
        )
          throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
        review = { policy: fresh.policy, at };
        const result = SafetyReportResultSchema.parse(await transport.request(parsed.data));
        requireEnabled();
        if (closed || result.phase !== "received") throw new Error("SAFETY_REPORT_UNAVAILABLE");
        return result;
      } finally {
        busy = false;
      }
    },
  };
}
