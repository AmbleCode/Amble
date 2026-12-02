import {
  SafetyReportRequestSchema,
  SafetyReportResultSchema,
  type SafetyReportPolicy,
  type SafetyReportResult,
} from "@getpaseo/protocol/safety-reporting";
import type { createSafetyReportTransport } from "../../../integrations/supabase/index.js";
import { isSafetyReportingEnabled, REPORT_POLICY_TTL_MS } from "./config.js";
export interface SafetyReportingDependencies {
  current(): { userId: string; generation: number } | null;
  authorize(): Promise<{ userId: string; generation: number; accessToken: string } | null>;
  send: ReturnType<typeof createSafetyReportTransport>;
  enabled?: () => boolean;
}
export function createSafetyReportingController(options: SafetyReportingDependencies) {
  const lifetime = new AbortController();
  let busy = false;
  let review: {
    userId: string;
    generation: number;
    policy: SafetyReportPolicy;
    at: number;
  } | null = null;
  const requireEnabled = () => {
    if (!(options.enabled ?? isSafetyReportingEnabled)()) {
      review = null;
      throw new Error("SAFETY_REPORT_SETUP_REQUIRED");
    }
  };
  const requireCurrent = (identity: { userId: string; generation: number }) => {
    const current = options.current();
    if (
      lifetime.signal.aborted ||
      current?.userId !== identity.userId ||
      current.generation !== identity.generation
    )
      throw new Error("ACCOUNT_AUTH_REQUIRED");
  };
  const requireReviewed = (identity: { userId: string; generation: number }, version: string) => {
    if (
      !review ||
      review.userId !== identity.userId ||
      review.generation !== identity.generation ||
      review.policy.version !== version ||
      Date.now() < review.at ||
      Date.now() - review.at >= REPORT_POLICY_TTL_MS
    )
      throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
  };
  return {
    close: () => lifetime.abort(),
    async request(raw: unknown): Promise<SafetyReportResult> {
      requireEnabled();
      const parsed = SafetyReportRequestSchema.safeParse(raw);
      if (!parsed.success) throw new Error("SAFETY_REPORT_INVALID");
      if (busy || lifetime.signal.aborted) throw new Error("SAFETY_REPORT_UNAVAILABLE");
      busy = true;
      try {
        const identity = await options.authorize();
        requireEnabled();
        if (!identity) throw new Error("ACCOUNT_AUTH_REQUIRED");
        requireCurrent(identity);
        const input = parsed.data;
        if (input.action === "submit") requireReviewed(identity, input.policyVersion);
        const reviewed = review;
        review = null;
        const at = Date.now();
        if (input.action === "submit") {
          review = reviewed;
          const fresh = SafetyReportResultSchema.parse(
            await options.send({ action: "policy" }, identity.accessToken, lifetime.signal),
          );
          requireCurrent(identity);
          requireEnabled();
          if (
            fresh.phase !== "policy" ||
            JSON.stringify(fresh.policy) !== JSON.stringify(reviewed?.policy) ||
            Date.now() - at >= REPORT_POLICY_TTL_MS
          )
            throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
          review = {
            userId: identity.userId,
            generation: identity.generation,
            policy: fresh.policy,
            at,
          };
        }
        const result = SafetyReportResultSchema.parse(
          await options.send(input, identity.accessToken, lifetime.signal),
        );
        requireCurrent(identity);
        requireEnabled();
        if (input.action === "policy" ? result.phase !== "policy" : result.phase !== "received")
          throw new Error("SAFETY_REPORT_UNAVAILABLE");
        if (result.phase === "policy" && Date.now() - at >= REPORT_POLICY_TTL_MS)
          throw new Error("SAFETY_REPORT_REVIEW_REQUIRED");
        if (result.phase === "policy")
          review = {
            userId: identity.userId,
            generation: identity.generation,
            policy: result.policy,
            at,
          };
        return result;
      } finally {
        busy = false;
      }
    },
  };
}
