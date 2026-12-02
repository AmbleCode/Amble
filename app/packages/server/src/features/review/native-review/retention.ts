import { NativeReviewReportSchema } from "@getpaseo/protocol/provider-workbench";
import type {
  AgentRuntimeInfo,
  AgentPersistenceHandle,
} from "../../../server/agent/agent-sdk-types.js";
function sameNativeSession(
  before: AgentPersistenceHandle,
  after: AgentPersistenceHandle,
  sessionId: string | null,
) {
  return (
    before.provider === after.provider &&
    before.sessionId === after.sessionId &&
    after.sessionId === sessionId
  );
}
function sameNativeHome(
  provider: "codex" | "claude",
  before: AgentPersistenceHandle,
  after: AgentPersistenceHandle,
) {
  const field = provider === "codex" ? "codexHomeKey" : "claudeHomeKey";
  const home = before.metadata?.[field];
  return typeof home === "string" && home.length > 0 && home === after.metadata?.[field];
}

/** Retain historical findings only across an exactly identified native session/home.
 * A new provider report always wins; currentness still requires a fresh source check. */
export function retainNativeReview(
  previous: AgentRuntimeInfo | undefined,
  next: AgentRuntimeInfo,
  before: AgentPersistenceHandle | null | undefined,
  after: AgentPersistenceHandle | null | undefined,
): AgentRuntimeInfo {
  if (
    next.extra?.["lyre.nativeReview"] !== undefined ||
    !previous?.sessionId ||
    previous.provider !== next.provider ||
    previous.sessionId !== next.sessionId ||
    !before ||
    !after ||
    !sameNativeSession(before, after, next.sessionId)
  )
    return next;
  const parsed = NativeReviewReportSchema.safeParse(previous.extra?.["lyre.nativeReview"]);
  if (
    !parsed.success ||
    parsed.data.sessionId !== next.sessionId ||
    parsed.data.provider !== next.provider ||
    after.provider !== next.provider
  )
    return next;
  if (!sameNativeHome(parsed.data.provider, before, after)) return next;
  const report =
    parsed.data.state === "running"
      ? { ...parsed.data, state: "unavailable" as const }
      : parsed.data;
  return { ...next, extra: { ...next.extra, "lyre.nativeReview": report } };
}
