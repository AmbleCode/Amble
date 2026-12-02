import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { isPaidTier } from "../../account-billing/entitlements/index.js";

export {
  registerCrossHostAgentToolsInScope,
  type CrossHostAgentToolCaller,
  type CrossHostAgentToolsPort,
  type CrossHostAgentToolsScope,
} from "./agent-tools.js";

/** Product release policy. V1 includes cross-host tools on Free. */
export const CROSS_HOST_TOOLS_REQUIRE_PAID: boolean = false;
export const CROSS_HOST_PAID_REQUIRED = "CROSS_HOST_PAID_REQUIRED";

/** Reads only the initiating host's verified lease; workers need no paid plan. */
export function createCrossHostToolAccess(
  tier: () => string | null | undefined,
  requirePaid = CROSS_HOST_TOOLS_REQUIRE_PAID,
) {
  return {
    allows(): boolean {
      if (!requirePaid) return true;
      try {
        return isPaidTier(tier());
      } catch {
        return false;
      }
    },
  };
}

export type CrossHostToolAccess = ReturnType<typeof createCrossHostToolAccess>;

/** Standalone/test compositions also retain the product release policy. */
export function resolveCrossHostToolAccess(access?: CrossHostToolAccess): CrossHostToolAccess {
  return access ?? createCrossHostToolAccess(() => null);
}

export function crossHostToolsAccessResponse(
  access: CrossHostToolAccess,
  requestId: string,
): Extract<SessionOutboundMessage, { type: "cross.host.tools.access.response" }> {
  const allowed = access.allows();
  return {
    type: "cross.host.tools.access.response",
    payload: { requestId, allowed, ...(allowed ? {} : { code: CROSS_HOST_PAID_REQUIRED }) },
  };
}
