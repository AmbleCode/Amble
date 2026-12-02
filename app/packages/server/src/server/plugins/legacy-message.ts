import type { LegacyMessageRoute } from "./index.js";

/** The request as the client sent it. The plugin receives it whole, without the transport envelope. */
interface LegacyRequest {
  type: string;
  requestId: string;
  [field: string]: unknown;
}

export interface LegacyMessageDeps {
  route(messageType: string): LegacyMessageRoute | undefined;
  /** Whether the session holds the feature's required authority right now. */
  authorized(access: LegacyMessageRoute["access"]): boolean;
  emit(message: unknown): void;
  /**
   * Checks a plugin's answer against the response shape previous-release clients parse. Returns
   * the checked message, or undefined when it does not match. Without it the answer is forwarded
   * as given.
   */
  parseResponse?(
    responseType: string,
    payload: Record<string, unknown>,
  ): { type: string; payload: unknown } | undefined;
}

// COMPAT(migratedFeatures): previous-release clients keep sending these request types after the
// host dropped its own handlers. Authorization for each type is mapped in operation-permissions
// and runs before dispatch; this only chooses between the owner plugin and the install state.
/**
 * Answers a previous-release request for a feature that moved to a plugin. Returns undefined
 * when the type is not a moved feature's, so the host's own handler continues to run.
 */
export function dispatchLegacyMessage(
  deps: LegacyMessageDeps,
  request: LegacyRequest,
): Promise<void> | undefined {
  const route = deps.route(request.type);
  if (!route) return undefined;
  const fail = (code: string, error: string) =>
    deps.emit({
      type: "rpc_error",
      payload: { requestId: request.requestId, requestType: request.type, code, error },
    });
  // Admission comes first: an unauthorized sender learns nothing about the feature or its owner.
  if (!deps.authorized(route.access)) {
    fail("FEATURE_DENIED", "This action requires host management access.");
    return Promise.resolve();
  }
  if (route.kind === "moved") {
    fail(
      "FEATURE_MOVED_TO_PLUGIN",
      `${route.featureLabel} is now a plugin. Install the ${route.pluginId} plugin on this computer to keep using it.`,
    );
    return Promise.resolve();
  }
  return invokeOwner(route, request, deps, fail);
}

async function invokeOwner(
  route: Extract<LegacyMessageRoute, { kind: "delegate" }>,
  request: LegacyRequest,
  deps: LegacyMessageDeps,
  fail: (code: string, error: string) => void,
): Promise<void> {
  let output: unknown;
  try {
    output = await route.invoke(request);
  } catch {
    fail("FEATURE_PLUGIN_FAILED", "The plugin could not complete this request. Try again.");
    return;
  }
  if (typeof output !== "object" || output === null || Array.isArray(output)) {
    fail("FEATURE_PLUGIN_FAILED", "The plugin returned an unusable answer.");
    return;
  }
  // Authority can be revoked while the plugin works; an answer never reaches a session that lost it.
  if (!deps.authorized(route.access)) return;
  const payload = { ...output, requestId: request.requestId };
  const checked = deps.parseResponse
    ? deps.parseResponse(route.responseType, payload)
    : { type: route.responseType, payload };
  if (!checked) {
    fail("FEATURE_PLUGIN_FAILED", "The plugin returned an unusable answer.");
    return;
  }
  deps.emit(checked);
}
