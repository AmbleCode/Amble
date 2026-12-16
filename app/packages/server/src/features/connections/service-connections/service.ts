import type {
  ConnectionsAccessTokenSaveResult,
  ServiceConnectionClientSaveResult,
  ServiceConnectionSummary,
  ServiceConnectionOAuthStartResult,
} from "@getpaseo/protocol/messages";
import { listIntegrationConnections } from "../integration-context/index.js";
import { CONNECTIONS_PLAN_REQUIRED } from "../plan/index.js";
import { OAUTH_SERVICES, TOKEN_SERVICES, findOAuthService } from "./catalog.js";
import { ServiceConnectionError } from "./errors.js";
import { findContentAdapter, invalidParamsMessage } from "./oauth/adapters.js";
import { loadOAuthClients, saveOAuthClients, type OAuthClients } from "./oauth/clients.js";
import type { ConnectionsReadOutcome } from "./oauth/content.js";
import { createOAuthFlow } from "./oauth/flow.js";
import { createAccessTokenProvider } from "./oauth/refresh.js";
import { createOAuthCredentialStore } from "./oauth/storage.js";

export interface ReadConnectionInput {
  providerId: string;
  operation: string;
  params?: unknown;
  signal?: AbortSignal;
}

const ACCESS_TOKEN_ERROR_MESSAGES = {
  not_connected: "Connect this service on the selected computer first.",
  needs_reauth: "The saved sign-in expired. Reconnect on the selected computer.",
  rate_limited: "The service is rate limiting requests. Try again shortly.",
  failed: "The service could not be reached to renew the sign-in. Try again shortly.",
} as const;

/** A pasted access token has no refresh path; providers usually issue one hour. */
const PASTED_TOKEN_TTL_MS = 55 * 60 * 1000;

/**
 * Values people paste in place of a token: an application (client) or tenant ID,
 * a Google client ID or secret, a refresh token or sign-in code, an email address
 * or a link. Access token formats vary, so nothing is required of a real one.
 */
const NOT_ACCESS_TOKEN_PATTERNS: readonly RegExp[] = [
  /^\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$/i,
  /\.apps\.googleusercontent\.com$/i,
  /^GOCSPX-/,
  /^[14]\/\/?/,
  /^[^@/]+@[^@/]+\.[a-z]{2,}$/i,
  /:\/\//,
];

function isObviouslyNotAccessToken(value: string): boolean {
  const unquoted = value.replace(/^["']+|["',;]+$/g, "");
  return NOT_ACCESS_TOKEN_PATTERNS.some((pattern) => pattern.test(unquoted));
}

export interface CreateServiceConnectionsOptions {
  paseoHome: string;
  isAuthorized: () => boolean;
  /** Whether the plan lets this computer connect a new service. */
  planAllows?: () => boolean;
  clients?: OAuthClients;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

/** One session owns its attempts. The host's credential files survive session disposal. */
export function createServiceConnectionsService(options: CreateServiceConnectionsOptions) {
  let loadedClients: OAuthClients | undefined;
  const clients = () => options.clients ?? (loadedClients ??= loadOAuthClients(options.paseoHome));
  const store = createOAuthCredentialStore(options.paseoHome);
  const now = options.now ?? Date.now;
  const fetchImpl = options.fetchImpl ?? fetch;
  const accessTokens = createAccessTokenProvider({ store, clients, fetchImpl, now });
  let disposed = false;
  const isAuthorized = () => !disposed && options.isAuthorized();
  const flow = createOAuthFlow({
    getClients: clients,
    store,
    now,
    fetchImpl: options.fetchImpl ?? fetch,
    isAuthorized,
  });
  function assertAuthorized() {
    if (!isAuthorized()) throw new ServiceConnectionError("CONNECTIONS_ACCESS_DENIED");
  }
  function summary(providerId: string): ServiceConnectionSummary {
    const service = findOAuthService(providerId);
    if (!service) throw new ServiceConnectionError("CONNECTIONS_UNKNOWN_PROVIDER");
    const base = {
      providerId,
      displayName: service.displayName,
      category: service.category,
      authKind: "oauth" as const,
      // The same lookup `read` uses, so the sheet cannot disagree with the read tool.
      contentReadable: findContentAdapter(providerId) !== null,
    };
    // Signing in again needs a client too, so say so instead of offering Reconnect.
    const reauth = {
      status: "needs_reauth" as const,
      ...(clients()[service.family] ? {} : { unavailableReason: "oauth_not_configured" as const }),
    };
    try {
      const credential = store.read(providerId);
      if (credential)
        return {
          ...base,
          ...(credential.expiresAt <= now() ? reauth : { status: "connected" as const }),
          connectedAt: credential.connectedAt,
          ...(credential.accountLabel ? { accountLabel: credential.accountLabel } : {}),
        };
    } catch {
      return { ...base, ...reauth };
    }
    return clients()[service.family]
      ? { ...base, status: "not_connected" }
      : { ...base, status: "unavailable", unavailableReason: "oauth_not_configured" };
  }
  return {
    list(): ServiceConnectionSummary[] {
      assertAuthorized();
      const tokens = listIntegrationConnections(
        options.paseoHome,
        true,
        TOKEN_SERVICES.map((service) => service.providerId),
      );
      const result: ServiceConnectionSummary[] = [
        ...OAUTH_SERVICES.map((service) => summary(service.providerId)),
        ...TOKEN_SERVICES.map(
          (service): ServiceConnectionSummary => ({
            ...service,
            authKind: "token",
            status: tokens.find((token) => token.provider === service.providerId)?.connected
              ? "connected"
              : "not_connected",
          }),
        ),
      ];
      assertAuthorized();
      return result;
    },
    async start(providerId: string): Promise<ServiceConnectionOAuthStartResult> {
      assertAuthorized();
      const service = findOAuthService(providerId);
      if (!service)
        return {
          status: "error",
          code: TOKEN_SERVICES.some((token) => token.providerId === providerId)
            ? "unsupported"
            : "unknown_provider",
          message: "OAuth is not available for this service.",
        };
      if (options.planAllows?.() === false)
        return { status: "error", code: "unsupported", message: CONNECTIONS_PLAN_REQUIRED };
      const result = await flow.start(service);
      assertAuthorized();
      return result;
    },
    status(attemptId: string) {
      assertAuthorized();
      const result = flow.status(attemptId);
      return {
        attemptStatus: result.attemptStatus,
        ...(result.providerId
          ? {
              connection: {
                ...summary(result.providerId),
                // The provider refused this computer's client, so the app can say why.
                ...(result.clientRejected
                  ? { unavailableReason: "oauth_not_configured" as const }
                  : {}),
              },
            }
          : {}),
      };
    },
    disconnect(providerId: string): ServiceConnectionSummary {
      assertAuthorized();
      if (!findOAuthService(providerId))
        throw new ServiceConnectionError("CONNECTIONS_UNKNOWN_PROVIDER");
      flow.cancel(providerId);
      store.remove(providerId);
      return summary(providerId);
    },
    /** Save the host's own OAuth client registration so Connect can run here. */
    saveClient(input: {
      providerId: string;
      clientId: string;
      clientSecret?: string;
    }): ServiceConnectionClientSaveResult {
      assertAuthorized();
      const service = findOAuthService(input.providerId);
      if (!service) {
        return {
          status: "error",
          code: TOKEN_SERVICES.some((token) => token.providerId === input.providerId)
            ? "unsupported"
            : "unknown_provider",
          message: "OAuth is not available for this service.",
        };
      }
      const clientId = input.clientId.trim();
      if (!clientId) {
        return { status: "error", code: "invalid_client", message: "Enter a client ID." };
      }
      const clientSecret = input.clientSecret?.trim();
      try {
        saveOAuthClients(options.paseoHome, service.family, {
          clientId,
          ...(clientSecret ? { clientSecret } : {}),
        });
      } catch {
        return {
          status: "error",
          code: "storage_unavailable",
          message: "Could not save the OAuth client on this computer.",
        };
      }
      loadedClients = undefined;
      assertAuthorized();
      return { status: "saved", connection: summary(input.providerId) };
    },
    /**
     * Store an owner-pasted access token. There is no refresh path, so the
     * credential expires on the provider's usual hour and the row returns to
     * `needs_reauth`. Nothing is sent to the provider at save time.
     */
    saveAccessToken(input: {
      providerId: string;
      accessToken: string;
    }): ConnectionsAccessTokenSaveResult {
      assertAuthorized();
      const service = findOAuthService(input.providerId);
      if (!service) {
        return {
          status: "error",
          code: TOKEN_SERVICES.some((token) => token.providerId === input.providerId)
            ? "unsupported"
            : "unknown_provider",
          message: "OAuth is not available for this service.",
        };
      }
      if (options.planAllows?.() === false)
        return { status: "error", code: "unsupported", message: CONNECTIONS_PLAN_REQUIRED };
      const accessToken = input.accessToken.trim();
      if (!/^[\x21-\x7e]+$/.test(accessToken) || isObviouslyNotAccessToken(accessToken)) {
        return {
          status: "error",
          code: "invalid_token",
          message: "That does not look like an access token.",
        };
      }
      try {
        store.write(input.providerId, {
          accessToken,
          expiresAt: now() + PASTED_TOKEN_TTL_MS,
          scopes: [],
          connectedAt: new Date(now()).toISOString(),
        });
      } catch {
        return {
          status: "error",
          code: "storage_unavailable",
          message: "Could not save the token on this computer.",
        };
      }
      assertAuthorized();
      return { status: "saved", connection: summary(input.providerId) };
    },
    /** One read-only provider operation. Authorization is rechecked around egress. */
    async read(input: ReadConnectionInput): Promise<ConnectionsReadOutcome> {
      assertAuthorized();
      const service = findOAuthService(input.providerId);
      const adapter = service ? findContentAdapter(input.providerId) : null;
      if (!service || !adapter || !adapter.operations[input.operation]) {
        return {
          status: "error",
          code: "unsupported_operation",
          message: "This service has no such read operation.",
        };
      }
      const token = await accessTokens.getAccessToken(input.providerId);
      if (token.status === "error") {
        return {
          status: "error",
          code: token.code,
          message: ACCESS_TOKEN_ERROR_MESSAGES[token.code],
        };
      }
      assertAuthorized();
      const outcome = await adapter.read({
        providerId: input.providerId,
        operation: input.operation,
        params: input.params ?? {},
        accessToken: token.accessToken,
        fetchImpl,
        ...(input.signal ? { signal: input.signal } : {}),
      });
      assertAuthorized();
      if (outcome.status === "error" && outcome.code === "invalid_input") {
        const message = invalidParamsMessage(
          adapter,
          input.providerId,
          input.operation,
          input.params ?? {},
        );
        if (message) return { ...outcome, message };
      }
      return outcome;
    },
    revoke() {
      flow.cancel();
    },
    async dispose() {
      disposed = true;
      await flow.dispose();
    },
  };
}
export type ServiceConnectionsService = ReturnType<typeof createServiceConnectionsService>;
