// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// OAuth consent, PKCE and callback verification routes adapt uezo/dots-bridge
// (Copyright (c) 2026 uezo, MIT) auth.py and webhooks.py state machines.
// Full notice: legal/licenses/dots-bridge-MIT.txt.
// OAuth authorization-server routes and MCP connector ingress. The daemon stays
// local; a user-managed HTTPS tunnel or a future paid relay ingress forwards to
// these self-authenticating routes. Authentication and the disabled gate run
// before body parsing.
import { Router, type Request, type Response } from "express";
import { isSameHostname } from "../../../../server/hostnames.js";
import {
  EXTERNAL_CONNECTOR_ROUTE,
  ExternalConnectorError,
  isHttpsUrl,
  isLoopbackHttpUrl,
} from "./contracts.js";
import { ExternalOAuthError, type ExternalConnectorService } from "./service.js";

const MAX_BODY_BYTES = 64 * 1024;
const BODY_TIMEOUT_MS = 15_000;

// Every path a hosted agent needs, spelled exactly. A new Connector route must be added here to
// work behind a tunnel; anything else stays behind the daemon's Host allowlist.
const PUBLIC_CONNECTOR_PATHS = new Set([
  ...[
    "/connector",
    "/connector/.well-known/oauth-protected-resource",
    "/connector/.well-known/oauth-authorization-server",
    "/.well-known/oauth-authorization-server",
    "/oauth/authorization-server",
    "/oauth/register",
    "/oauth/authorize",
    "/oauth/consent",
    "/oauth/token",
    "/oauth/revoke",
  ].map((route) => `/api/external-bots${route}`),
  "/.well-known/oauth-protected-resource/api/external-bots/connector",
  "/.well-known/oauth-authorization-server/api/external-bots",
]);

export function isPublicConnectorPath(path: string): boolean {
  return PUBLIC_CONNECTOR_PATHS.has(path);
}

/**
 * Whether the Host allowlist should let this request through: a Connector route, addressed to the
 * public origin the owner saved, while the connector is on. The routes still authenticate.
 */
export function isPublicConnectorRequest(
  service: ExternalConnectorService | undefined,
  request: { path: string; hostHeader: string | undefined },
): boolean {
  if (!isPublicConnectorPath(request.path)) return false;
  const hostname = service?.publicHostname();
  return Boolean(hostname) && isSameHostname(request.hostHeader, hostname!);
}

function htmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function readBody(request: Request, limit = MAX_BODY_BYTES): Promise<Buffer> {
  const declared = Number(request.headers["content-length"] ?? "0");
  if (Number.isFinite(declared) && declared > limit) throw new Error("BODY_TOO_LARGE");
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    total += chunk.length;
    if (total > limit) throw new Error("BODY_TOO_LARGE");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function formToObject(body: Buffer): Record<string, string> {
  const params = new URLSearchParams(body.toString("utf8"));
  const record: Record<string, string> = {};
  for (const [key, value] of params) {
    if (key in record) throw new Error("DUPLICATE_FIELD");
    record[key] = value;
  }
  return record;
}

async function allowOrigin(request: Request, service: ExternalConnectorService): Promise<boolean> {
  const origin = request.headers.origin;
  if (typeof origin !== "string") return false;
  const status = await service.status();
  if (!status.publicOrigin) return false;
  try {
    const expected = new URL(status.publicOrigin).origin;
    return new URL(origin).origin === expected;
  } catch {
    return false;
  }
}

export function createExternalConnectorRoutes(service: () => ExternalConnectorService | undefined) {
  const router = Router();
  const current = (): ExternalConnectorService => {
    const value = service();
    if (!value) throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE");
    return value;
  };

  const metadata = async (response: Response, work: () => Promise<object>): Promise<void> => {
    try {
      const value = current();
      if (!(await value.status()).enabled)
        throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE");
      const result = await work();
      response.type("application/json").send(JSON.stringify(result));
    } catch {
      response
        .status(404)
        .type("application/json")
        .send(JSON.stringify({ error: "Not found" }));
    }
  };

  router.get("/.well-known/oauth-authorization-server", (_request, response) => {
    void metadata(response, async () => await current().oauthAuthorizationServerMetadata());
  });
  router.get("/oauth/authorization-server", (_request, response) => {
    void metadata(response, async () => await current().oauthAuthorizationServerMetadata());
  });
  router.get("/connector/.well-known/oauth-protected-resource", (_request, response) => {
    void metadata(response, async () => await current().oauthProtectedResourceMetadata());
  });
  router.get("/connector/.well-known/oauth-authorization-server", (_request, response) => {
    void metadata(response, async () => await current().oauthAuthorizationServerMetadata());
  });

  router.post("/oauth/register", (request, response) => {
    void (async () => {
      try {
        const value = current();
        if (!(await value.status()).enabled) {
          response.sendStatus(404);
          return;
        }
        const body = JSON.parse((await readBody(request)).toString("utf8"));
        const result = await value.registerOAuthClient(body);
        response.status(201).type("application/json").send(JSON.stringify(result));
      } catch (error) {
        const status = error instanceof ExternalOAuthError ? error.status : 400;
        const code = error instanceof ExternalOAuthError ? error.error : "invalid_client_metadata";
        response.status(status).json({ error: code });
      }
    })();
  });

  router.get("/oauth/authorize", (request, response) => {
    void (async () => {
      try {
        const value = current();
        if (!(await value.status()).enabled) {
          response.sendStatus(404);
          return;
        }
        const query: Record<string, string> = {};
        for (const [key, entry] of Object.entries(request.query)) {
          if (typeof entry === "string") query[key] = entry;
          else if (Array.isArray(entry) && entry.length === 1 && typeof entry[0] === "string")
            query[key] = entry[0];
          else throw new ExternalOAuthError("invalid_request", 400);
        }
        const pending = await value.beginAuthorization(query);
        const consent = await value.createConsentSession(pending.requestId);
        const botOptions = consent.bots
          .map(
            (bot) =>
              `<option value="${htmlEscape(bot.id)}">${htmlEscape(bot.name)} (${htmlEscape(bot.vendor)})</option>`,
          )
          .join("");
        const scopes = consent.scopes.map((scope) => `<li>${htmlEscape(scope)}</li>`).join("");
        const body = `<!doctype html><html><head><meta charset="utf-8"><title>Connect Amble</title></head><body><h1>Connect Amble</h1><p>${htmlEscape(consent.clientName)} wants to connect as an external Amble Bot.</p><p>Requested permissions:</p><ul>${scopes}</ul><form method="post" action="/api/external-bots/oauth/consent"><input type="hidden" name="request_id" value="${htmlEscape(pending.requestId)}"><label>Bot <select name="bot_id" required>${botOptions}</select></label><label>Bot consent key <input type="password" name="consent_key" required autocomplete="off"></label><button type="submit">Allow</button></form><p>Only approve on this computer's own Amble screen. This permission lets the hosted agent see only tasks assigned to the selected Bot.</p></body></html>`;
        response
          .status(200)
          .type("text/html; charset=utf-8")
          .set({
            "Cache-Control": "no-store",
            "Content-Security-Policy":
              "default-src 'none'; form-action 'self' https: http://127.0.0.1:* http://localhost:*; frame-ancestors 'none'; base-uri 'none'",
            "Referrer-Policy": "same-origin",
            "X-Content-Type-Options": "nosniff",
          })
          .cookie("amble_oauth_csrf", consent.csrf, {
            path: "/api/external-bots/oauth",
            httpOnly: true,
            sameSite: "strict",
            secure: true,
            maxAge: 300_000,
          })
          .send(body);
      } catch (error) {
        const status = error instanceof ExternalOAuthError ? error.status : 400;
        const code = error instanceof ExternalOAuthError ? error.error : "invalid_request";
        response.status(status).json({ error: code });
      }
    })();
  });

  router.post("/oauth/consent", (request, response) => {
    void (async () => {
      try {
        const value = current();
        if (!(await value.status()).enabled) {
          response.sendStatus(404);
          return;
        }
        if (!(await allowOrigin(request, value))) {
          response
            .status(403)
            .type("application/json")
            .send(JSON.stringify({ error: "invalid_request" }));
          return;
        }
        const cookie = request.headers.cookie ?? "";
        const csrf = /(?:^|;\s*)amble_oauth_csrf=([^;]+)/u.exec(cookie)?.[1];
        if (!csrf) throw new ExternalOAuthError("invalid_request", 400);
        const form = formToObject(await readBody(request, 8192));
        const requestId = form.request_id;
        const botId = form.bot_id;
        const consentKey = form.consent_key;
        if (!requestId || !botId || !consentKey)
          throw new ExternalOAuthError("invalid_request", 400);
        const result = await current().approveAuthorization({
          requestId,
          csrf: decodeURIComponent(csrf),
          botId,
          consentKey,
        });
        const target = new URL(result.redirectUri);
        target.searchParams.set("code", result.code);
        if (result.state !== undefined) target.searchParams.set("state", result.state);
        response.status(302).set("Location", target.toString()).send();
      } catch (error) {
        const status = error instanceof ExternalOAuthError ? error.status : 400;
        const code = error instanceof ExternalOAuthError ? error.error : "invalid_request";
        response.status(status).json({ error: code });
      }
    })();
  });

  router.post("/oauth/token", (request, response) => {
    void (async () => {
      try {
        const value = current();
        if (!(await value.status()).enabled) {
          response.sendStatus(404);
          return;
        }
        const body = await readBody(request, 8192);
        const form = formToObject(body);
        const result = await value.exchangeToken(form);
        response
          .status(200)
          .type("application/json")
          .set("Cache-Control", "no-store")
          .send(JSON.stringify(result));
      } catch (error) {
        const status = error instanceof ExternalOAuthError ? error.status : 400;
        const code = error instanceof ExternalOAuthError ? error.error : "invalid_request";
        response.status(status).json({ error: code });
      }
    })();
  });

  router.post("/oauth/revoke", (request, response) => {
    void (async () => {
      try {
        const value = current();
        if (!(await value.status()).enabled) {
          response.sendStatus(404);
          return;
        }
        const form = formToObject(await readBody(request, 8192));
        await value.revokeOAuthToken(form);
        response.status(200).type("application/json").send(JSON.stringify({}));
      } catch {
        response.status(200).type("application/json").send(JSON.stringify({}));
      }
    })();
  });

  // MCP connector endpoint: self-authenticates before parsing the body.
  router.all("/connector", (request, response) => {
    void (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), BODY_TIMEOUT_MS);
      (timeout as unknown as { unref?: () => void }).unref?.();
      try {
        const value = current();
        if (!value) {
          response.sendStatus(404);
          return;
        }
        const status = await value.status();
        if (!status.enabled) {
          response.sendStatus(404);
          return;
        }
        if (request.method !== "POST") {
          response.status(405).json({
            jsonrpc: "2.0",
            error: { code: -32000, message: "Method not allowed" },
            id: null,
          });
          return;
        }
        if (
          request.headers["content-encoding"] &&
          request.headers["content-encoding"] !== "identity"
        ) {
          response.sendStatus(415);
          return;
        }
        const authorization = request.headers.authorization ?? "";
        const match = /^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/u.exec(authorization.trim());
        const auth = match ? await value.authenticateBearer(match[1]!) : null;
        if (!auth) {
          const resourceMetadata = status.publicOrigin
            ? `${status.publicOrigin}${EXTERNAL_CONNECTOR_ROUTE}/.well-known/oauth-protected-resource`
            : undefined;
          response
            .status(401)
            .set(
              "WWW-Authenticate",
              `Bearer${resourceMetadata ? ` resource_metadata="${resourceMetadata}"` : ""}`,
            )
            .type("application/json")
            .send(
              JSON.stringify({
                jsonrpc: "2.0",
                error: { code: -32001, message: "Unauthorized" },
                id: null,
              }),
            );
          return;
        }
        const rawBody = await readBody(request);
        if (controller.signal.aborted) return;
        let parsedBody: unknown;
        try {
          parsedBody = JSON.parse(rawBody.toString("utf8"));
        } catch {
          response.status(400).json({
            jsonrpc: "2.0",
            error: { code: -32700, message: "Parse error" },
            id: null,
          });
          return;
        }
        // The MCP server libraries load with the first request, not with the daemon.
        const { toNodeHandler } = await import("@modelcontextprotocol/node");
        const { createMcpHandler } = await import("@modelcontextprotocol/server");
        const { createExternalBotMcpServer } = await import("./mcp.js");
        const handler = createMcpHandler(
          () => createExternalBotMcpServer(value, auth.botId, auth),
          {
            legacy: "stateless",
            maxRequestBodySize: MAX_BODY_BYTES,
            onerror: () => undefined,
          },
        );
        try {
          await toNodeHandler(handler)(
            request as unknown as import("node:http").IncomingMessage,
            response as unknown as import("node:http").ServerResponse,
            parsedBody,
          );
        } finally {
          await handler.close();
        }
      } catch (error) {
        if (!response.headersSent && !response.destroyed) {
          const status = error instanceof ExternalConnectorError ? 503 : 400;
          response.status(status).json({
            jsonrpc: "2.0",
            error: {
              code: status === 503 ? -32603 : -32700,
              message: status === 503 ? "Connector unavailable" : "Bad request",
            },
            id: null,
          });
        }
      } finally {
        clearTimeout(timeout);
      }
    })();
  });

  return router;
}

/** Root well-known aliases for RFC 9728/8414 clients that probe before reading WWW-Authenticate. */
export function createExternalConnectorWellKnownRoutes(
  service: () => ExternalConnectorService | undefined,
) {
  const router = Router();
  const send = (response: Response, work: () => Promise<object>) => {
    void (async () => {
      try {
        const value = service();
        if (!value) {
          response.status(404).json({ error: "Not found" });
          return;
        }
        void value;
        response.type("application/json").send(JSON.stringify(await work()));
      } catch {
        response.status(404).json({ error: "Not found" });
      }
    })();
  };
  router.get(
    "/.well-known/oauth-protected-resource/api/external-bots/connector",
    (_request, response) => {
      send(response, async () => await service()!.oauthProtectedResourceMetadata());
    },
  );
  router.get("/.well-known/oauth-authorization-server/api/external-bots", (_request, response) => {
    send(response, async () => await service()!.oauthAuthorizationServerMetadata());
  });
  return router;
}

export function isPublicBaseUrlForRequest(value: string): boolean {
  return isHttpsUrl(value) || isLoopbackHttpUrl(value);
}
