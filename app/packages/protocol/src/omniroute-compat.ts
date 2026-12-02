import { z } from "zod";

/**
 * COMPAT(omniroute): OmniRoute was removed from Amble on 2026-11-25 (ADR-0246). Earlier releases
 * sent and answered these messages and advertised the runtime status below, so they stay parseable
 * after the feature is gone. The shapes are deliberately loose: nothing reads these fields any more,
 * and no host answers a request. Remove this file, its imports in `messages.ts` and the
 * `omniRoute*` capability flags after 2027-06-01.
 */
const LegacyRequestId = z.string();

function legacyRequest<T extends string>(type: T) {
  return z.object({ type: z.literal(type), requestId: LegacyRequestId }).passthrough();
}

function legacyResponse<T extends string>(type: T) {
  return z
    .object({
      type: z.literal(type),
      payload: z.object({ requestId: LegacyRequestId }).passthrough(),
    })
    .passthrough();
}

export const OmniRouteManageRequestSchema = legacyRequest("omniroute.manage.request");
export const OmniRouteManageResponseSchema = legacyResponse("omniroute.manage.response");
export const OmniRouteRuntimeInstallRequestSchema = legacyRequest(
  "omniroute.runtime.install.request",
);
export const OmniRouteRuntimeInstallResponseSchema = legacyResponse(
  "omniroute.runtime.install.response",
);
export const OmniRouteRuntimeUpdateRequestSchema = legacyRequest(
  "omniroute.runtime.update.request",
);
export const OmniRouteRuntimeUpdateResponseSchema = legacyResponse(
  "omniroute.runtime.update.response",
);

/** The runtime update status an earlier host advertised in `server_info.features`. */
export const OmniRouteRuntimeUpdateStatusSchema = z
  .object({ state: z.string(), automatic: z.boolean() })
  .passthrough();
