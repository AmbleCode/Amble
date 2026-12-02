import {
  CloudWorkspaceBridgeRequestSchema,
  CloudWorkspaceErrorSchema,
  cloudWorkspaceRequestRoute,
  cloudWorkspaceResponseSchema,
  type CloudWorkspaceBridgeRequest,
} from "@getpaseo/protocol/cloud-workspaces";

/** Capabilities this client can consume; ignored by older control services. */
const CLOUD_REQUEST_FEATURES = "checkpoint-import";

export class CloudWorkspaceTransportError extends Error {
  constructor(
    readonly code: string,
    readonly retryable = false,
    readonly operationId?: string,
  ) {
    super(code);
    this.name = "CloudWorkspaceTransportError";
  }
}

export function cloudControlOrigin(value: string): string {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new CloudWorkspaceTransportError("CLOUD_CONTROL_CONFIGURATION_INVALID");
  }
  return url.origin;
}

async function readJson(response: Response): Promise<unknown> {
  const maxBytes = 2 * 1024 * 1024;
  if (!response.body || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new CloudWorkspaceTransportError("CLOUD_CONTROL_RESPONSE_INVALID");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes)
        throw new CloudWorkspaceTransportError("CLOUD_CONTROL_RESPONSE_INVALID");
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function assertAccountTransportIdentity(identity: { accessToken: string; signal?: AbortSignal }) {
  if (!identity.accessToken || /[\r\n]/.test(identity.accessToken) || identity.signal?.aborted) {
    throw new CloudWorkspaceTransportError("ACCOUNT_AUTH_REQUIRED");
  }
}

/** Stops, deletes and the like: the control service answers once the provider has acted. */
const MUTATION_TIMEOUT_MS = 120_000;
/**
 * Create and start do not answer until the new machine reports ready, which the control service
 * allows up to 5 minutes for. Waiting less ends a create that is going fine as "unknown".
 */
const PROVISION_TIMEOUT_MS = 330_000;

function requestTimeoutMs(request: CloudWorkspaceBridgeRequest, method: string): number {
  if (method === "GET") return 30_000;
  return request.action === "create" || request.action === "start"
    ? PROVISION_TIMEOUT_MS
    : MUTATION_TIMEOUT_MS;
}

/** Fixed account-service origin; no renderer URL, cookie or infrastructure credentials. */
export function createCloudWorkspacesTransport(deps: {
  endpoint: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}) {
  const origin = cloudControlOrigin(deps.endpoint);
  const fetcher = deps.fetch ?? fetch;
  return async (
    raw: CloudWorkspaceBridgeRequest,
    identity: { accessToken: string; signal?: AbortSignal },
  ): Promise<unknown> => {
    const request = CloudWorkspaceBridgeRequestSchema.parse(raw);
    const route = cloudWorkspaceRequestRoute(request);
    assertAccountTransportIdentity(identity);
    const abort = new AbortController();
    const onAbort = () => abort.abort();
    identity.signal?.addEventListener("abort", onAbort, { once: true });
    // Giving up early leaves the person with an "unknown" result for work that did finish, so
    // writes wait longer than reads, and provisioning longer still.
    const timeout = setTimeout(onAbort, deps.timeoutMs ?? requestTimeoutMs(request, route.method));
    try {
      const response = await fetcher(new URL(route.path, origin), {
        method: route.method,
        headers: {
          Authorization: `Bearer ${identity.accessToken}`,
          Accept: "application/json",
          "X-Amble-Cloud-Features": CLOUD_REQUEST_FEATURES,
          // COMPAT(lyreWireNames): a pre-rename host reads the old spelling; remove after 2027-05-16.
          "X-Lyre-Cloud-Features": CLOUD_REQUEST_FEATURES,
          ...(route.body ? { "Content-Type": "application/json" } : {}),
          ...(route.requestId ? { "Idempotency-Key": route.requestId } : {}),
        },
        ...(route.body ? { body: JSON.stringify(route.body) } : {}),
        signal: abort.signal,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
      });
      const body = await readJson(response);
      if (!response.ok) {
        const failure = CloudWorkspaceErrorSchema.safeParse(body);
        throw new CloudWorkspaceTransportError(
          failure.success ? failure.data.error.code : "CLOUD_CONTROL_REQUEST_FAILED",
          failure.success && failure.data.error.retryable,
          failure.success ? failure.data.error.operationId : route.requestId,
        );
      }
      const result = cloudWorkspaceResponseSchema(request).safeParse(body);
      if (!result.success) throw new CloudWorkspaceTransportError("CLOUD_CONTROL_RESPONSE_INVALID");
      if (abort.signal.aborted) throw new CloudWorkspaceTransportError("ACCOUNT_AUTH_REQUIRED");
      return result.data;
    } catch (error) {
      if (error instanceof CloudWorkspaceTransportError) throw error;
      // eslint-disable-next-line preserve-caught-error -- Only safe diagnostics cross the account service boundary.
      throw new CloudWorkspaceTransportError(
        identity.signal?.aborted ? "ACCOUNT_AUTH_REQUIRED" : "CLOUD_CONTROL_OUTCOME_UNKNOWN",
        route.method === "GET",
        route.requestId,
      );
    } finally {
      clearTimeout(timeout);
      identity.signal?.removeEventListener("abort", onAbort);
    }
  };
}
