import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type {
  ServiceConnectionOAuthAttemptStatus,
  ServiceConnectionOAuthStartResult,
} from "@getpaseo/protocol/messages";
import type { OAuthServiceDefinition } from "../catalog.js";
import { OAUTH_ENDPOINTS, type OAuthClients } from "./clients.js";
import { OAuthClientRejectedError } from "../errors.js";
import { exchangeOAuthToken } from "./exchange.js";
import {
  CALLBACK_MAX_CODE_LENGTH,
  CALLBACK_MAX_HEADER_BYTES,
  parseOAuthCallback,
  rejectUnreadableCallback,
} from "./callback.js";
import type { OAuthCredential, OAuthCredentialStore } from "./storage.js";

const ATTEMPT_TTL_MS = 5 * 60 * 1000;
/** OpenID scopes that put the account's address in the ID token, so Amble can show it. */
const IDENTITY_SCOPES = {
  google: ["openid", "email"],
  microsoft: ["openid", "profile", "email", "offline_access"],
} as const;
interface Attempt {
  id: string;
  providerId: string;
  status: ServiceConnectionOAuthAttemptStatus;
  expiresAt: number;
  controller: AbortController;
  server?: Server;
  timer?: ReturnType<typeof setTimeout>;
  consumed: boolean;
  binding: boolean;
  clientRejected?: boolean;
}

export function createOAuthFlow(options: {
  getClients: () => OAuthClients;
  store: OAuthCredentialStore;
  fetchImpl: typeof fetch;
  isAuthorized: () => boolean;
  now: () => number;
}) {
  const attempts = new Map<string, Attempt>();
  const work = new Set<Promise<void>>();
  const closures = new Set<Promise<void>>();
  function close(attempt: Attempt) {
    clearTimeout(attempt.timer);
    attempt.controller.abort();
    if (attempt.server) {
      const server = attempt.server;
      attempt.server = undefined;
      const closed = new Promise<void>((resolve) => {
        const stop = () => {
          server.close(() => resolve());
          server.closeIdleConnections();
        };
        if (server.listening) stop();
        else if (attempt.binding) {
          server.once("listening", stop);
          server.once("error", () => resolve());
        } else resolve();
      });
      closures.add(closed);
      void closed.finally(() => closures.delete(closed));
    }
  }
  function finish(attempt: Attempt, status: ServiceConnectionOAuthAttemptStatus) {
    attempt.status = status;
    close(attempt);
  }
  function current(attempt: Attempt, revision: string) {
    if (
      !options.isAuthorized() ||
      attempt.controller.signal.aborted ||
      options.now() >= attempt.expiresAt ||
      options.store.revision(attempt.providerId) !== revision
    )
      throw new Error();
  }
  function expire() {
    for (const attempt of attempts.values()) {
      if (attempt.status === "pending" && options.now() >= attempt.expiresAt)
        finish(attempt, "expired");
      if (options.now() >= attempt.expiresAt + ATTEMPT_TTL_MS) attempts.delete(attempt.id);
    }
  }
  return {
    async start(service: OAuthServiceDefinition): Promise<ServiceConnectionOAuthStartResult> {
      expire();
      if (!options.isAuthorized())
        return {
          status: "error",
          code: "unsupported",
          message: "Connections access is unavailable.",
        };
      const client = options.getClients()[service.family];
      if (!client)
        return {
          status: "error",
          code: "oauth_not_configured",
          message: "OAuth is not configured on this computer.",
        };
      const pending = [...attempts.values()].filter(
        (attempt) => attempt.providerId === service.providerId && attempt.status === "pending",
      );
      // A code already being exchanged may still store a credential, and a listener that is
      // still binding belongs to a start that has not answered yet. Anything else is a sign-in
      // page nobody came back from, so the new start replaces it.
      const busy = pending.some((attempt) => attempt.consumed || attempt.binding);
      if (!busy)
        for (const abandoned of pending) {
          finish(abandoned, "expired");
          attempts.delete(abandoned.id);
        }
      if (busy || attempts.size >= 32)
        return {
          status: "error",
          code: "already_pending",
          message: "Finish the current connection attempt or wait for it to expire.",
        };
      const attempt: Attempt = {
        id: randomUUID(),
        providerId: service.providerId,
        status: "pending",
        expiresAt: options.now() + ATTEMPT_TTL_MS,
        controller: new AbortController(),
        consumed: false,
        binding: false,
      };
      attempts.set(attempt.id, attempt);
      const state = randomBytes(32).toString("base64url");
      const verifier = randomBytes(32).toString("base64url");
      let redirectUri: string;
      let revision: string;
      try {
        revision = options.store.revision(service.providerId);
        const server = createServer(
          { maxHeaderSize: CALLBACK_MAX_HEADER_BYTES },
          (request, response) => {
            response.setHeader("Cache-Control", "no-store");
            response.setHeader("Content-Type", "text/plain; charset=utf-8");
            response.setHeader("X-Content-Type-Options", "nosniff");
            response.setHeader("Referrer-Policy", "no-referrer");
            response.setHeader(
              "Content-Security-Policy",
              "default-src 'none'; frame-ancestors 'none'",
            );
            const reject = () => {
              response.writeHead(400);
              response.end("Invalid connection callback.");
            };
            const url = parseOAuthCallback(request, redirectUri, state);
            if (!url || attempt.consumed || attempt.status !== "pending") return reject();
            try {
              current(attempt, revision);
            } catch {
              finish(attempt, "failed");
              return reject();
            }
            attempt.consumed = true; // Consume before any asynchronous token exchange.
            const providerError = url.searchParams.get("error");
            const code = url.searchParams.get("code");
            if (
              providerError ||
              !code ||
              code.length > CALLBACK_MAX_CODE_LENGTH ||
              url.searchParams.getAll("code").length !== 1
            ) {
              response.end("Connection was not completed. Return to Amble.");
              finish(attempt, providerError === "access_denied" ? "denied" : "failed");
              return;
            }
            // No token, code, identity or provider error is reflected into the page.
            response.end("Authorization received. Return to Amble to check the connection.");
            const task = (async () => {
              try {
                const credential: OAuthCredential = await exchangeOAuthToken({
                  service,
                  client,
                  grant: { code, verifier, redirectUri },
                  signal: attempt.controller.signal,
                  fetchImpl: options.fetchImpl,
                  now: options.now(),
                });
                current(attempt, revision);
                options.store.write(service.providerId, credential);
                finish(attempt, "connected");
              } catch (error) {
                attempt.clientRejected = error instanceof OAuthClientRejectedError;
                if (attempt.status === "pending")
                  finish(attempt, options.now() >= attempt.expiresAt ? "expired" : "failed");
              }
            })();
            work.add(task);
            void task.finally(() => work.delete(task));
          },
        );
        server.on("clientError", rejectUnreadableCallback);
        server.requestTimeout = 5000;
        server.headersTimeout = 5000;
        server.timeout = 5000;
        server.maxConnections = 8;
        attempt.server = server;
        attempt.binding = true;
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(0, "127.0.0.1", () => {
            server.off("error", reject);
            resolve();
          });
        });
        attempt.binding = false;
        server.on("error", () => {
          if (attempt.status === "pending") finish(attempt, "failed");
        });
        const address = server.address();
        if (!address || typeof address === "string") throw new Error();
        // Microsoft documents dynamic-port matching for localhost. Google uses
        // the IP-literal native redirect; the listener always binds IPv4 loopback.
        const hostname = service.family === "microsoft" ? "localhost" : "127.0.0.1";
        redirectUri = `http://${hostname}:${address.port}/oauth/callback`;
        current(attempt, revision);
        attempt.timer = setTimeout(() => finish(attempt, "expired"), ATTEMPT_TTL_MS);
        attempt.timer.unref();
        server.unref();
        const url = new URL(OAUTH_ENDPOINTS[service.family].authorize);
        for (const [name, value] of Object.entries({
          client_id: client.clientId,
          redirect_uri: redirectUri,
          response_type: "code",
          state,
          code_challenge: createHash("sha256").update(verifier).digest("base64url"),
          code_challenge_method: "S256",
          scope: [...service.scopes, ...IDENTITY_SCOPES[service.family]].join(" "),
          // Always offer the account chooser; otherwise the browser's current account is used.
          // Google also needs `consent` to issue a refresh token on a repeat sign-in.
          prompt: service.family === "google" ? "select_account consent" : "select_account",
        }))
          url.searchParams.set(name, value);
        if (service.family === "google") {
          url.searchParams.set("access_type", "offline");
        }
        return {
          status: "started",
          attemptId: attempt.id,
          authorizationUrl: url.toString(),
          expiresAt: new Date(attempt.expiresAt).toISOString(),
        };
      } catch {
        attempt.binding = false;
        finish(attempt, "failed");
        return {
          status: "error",
          code: "unsupported",
          message:
            "This computer could not start the OAuth callback. Try again on the selected computer.",
        };
      }
    },
    status(attemptId: string): {
      attemptStatus: ServiceConnectionOAuthAttemptStatus;
      providerId?: string;
      clientRejected?: boolean;
    } {
      expire();
      if (!options.isAuthorized()) return { attemptStatus: "failed" };
      const attempt = attempts.get(attemptId);
      return attempt
        ? {
            attemptStatus: attempt.status,
            providerId: attempt.providerId,
            ...(attempt.clientRejected ? { clientRejected: true } : {}),
          }
        : { attemptStatus: "expired" };
    },
    cancel(providerId?: string) {
      for (const attempt of attempts.values())
        if (attempt.status === "pending" && (!providerId || attempt.providerId === providerId))
          finish(attempt, "failed");
    },
    async dispose() {
      this.cancel();
      await Promise.allSettled([...work, ...closures]);
      attempts.clear();
    },
  };
}
