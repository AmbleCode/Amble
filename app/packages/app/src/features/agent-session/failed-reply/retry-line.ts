// Puts Claude's retrying line (server/src/server/agent/providers/claude/api-retry.ts) in the
// app's language. The wording follows Hermes Conduit's wait line ("rate limited, retrying in 60s
// (attempt 2/3)"). Every other tool row passes through untouched.
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { i18n } from "@/i18n/i18next";

interface RetryLineCall {
  status: string;
  detail: ToolCallDetail;
  metadata?: Record<string, unknown>;
}

function closingKey(
  status: string
): "reconnectedAfter" | "gaveUp" | "stoppedAfter" | null {
  if (status === "completed") return "reconnectedAfter";
  if (status === "failed") return "gaveUp";
  return status === "canceled" ? "stoppedAfter" : null;
}

export function retryLineDetail(call: RetryLineCall): ToolCallDetail {
  const { detail, metadata } = call;
  if (metadata?.source !== "claude_api_retry" || detail.type !== "plain_text")
    return detail;
  // A closed episode names its attempts and the time waited (counts only, see retry-episode.ts).
  const closing = closingKey(call.status);
  const attempts = Number(metadata.attempts);
  if (closing && Number.isFinite(attempts) && attempts > 0) {
    const seconds = Math.round(Number(metadata.waitedSeconds) || 0);
    return {
      ...detail,
      label: i18n.t(`failedReply.retry.${closing}`, { attempts, seconds }),
    };
  }
  if (call.status === "completed")
    return { ...detail, label: i18n.t("failedReply.retry.reconnected") };
  const key = metadata.rateLimited === true ? "rateLimited" : "retrying";
  return {
    ...detail,
    label: i18n.t(`failedReply.retry.${key}`, {
      seconds: Number(metadata.delaySeconds),
      attempt: Number(metadata.attempt),
      max: Number(metadata.maxRetries),
    }),
  };
}
