import { createServer, type Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { guardedFetch, McpOauthNetworkError, type GuardedFetch } from "./network.js";
import {
  buildAuthorizationUrl,
  discoverAuthorizationServer,
  exchangeCode,
  McpOauthError,
  refreshRecord,
  registerClient,
  type OauthClient,
} from "./oauth.js";
import { createPkce, randomState } from "./pkce.js";
import { McpOauthStoreError, type McpOauthRecord, type McpOauthStore } from "./store.js";

const FLOW_LIFETIME_MS = 5 * 60_000;
const REFRESH_SKEW_MS = 60_000;
const BEARER_TOKEN = /^[A-Za-z0-9\-._~+/]+=*$/;

export type McpOauthStatus =
  | { state: "disconnected" }
  | { state: "pending" }
  | { state: "connected"; expiresAt?: number; scope?: string }
  | { state: "needs-sign-in" }
  | { state: "failed"; code: string };

export interface McpOauthServiceDeps {
  store: McpOauthStore;
  /** Opens the authorization URL in a browser on the host computer. */
  openUrl(url: string): Promise<void>;
  fetch?: GuardedFetch;
  now?: () => number;
  flowLifetimeMs?: number;
}

export interface McpOauthStartInput {
  /** Registry server name. */
  name: string;
  serverUrl: string;
  scope?: string;
  /** Only needed when the authorization server offers no dynamic registration. */
  client?: OauthClient;
}

interface Flow {
  name: string;
  server: Server;
  timer: NodeJS.Timeout;
  /** The exact saved URL the flow was started for; a changed entry retires the flow. */
  serverUrl: string;
  epoch: number;
}

/** A newer start, disconnect or registry edit replaced this flow before it finished. */
class SupersededFlow extends Error {}

const same = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
  connection: "close",
} as const;

/**
 * Host-side OAuth for remote MCP servers (ADR-0150). Callers must already have checked
 * `daemon.manage`; this module trusts nothing it is handed except the registry name.
 */
export class McpOauthService {
  private readonly flows = new Map<string, Flow>();
  private readonly outcome = new Map<string, McpOauthStatus>();
  private readonly refreshing = new Map<string, Promise<McpOauthRecord>>();
  private readonly refreshFailed = new Set<string>();
  /** Monotonic per-name generation. Every start, disconnect and registry edit retires one. */
  private readonly epochs = new Map<string, number>();
  private readonly fetch: GuardedFetch;
  private readonly now: () => number;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: McpOauthServiceDeps) {
    this.fetch = deps.fetch ?? guardedFetch;
    this.now = deps.now ?? Date.now;
  }

  private epoch(name: string): number {
    return this.epochs.get(name) ?? 0;
  }

  private bump(name: string): number {
    const next = this.epoch(name) + 1;
    this.epochs.set(name, next);
    return next;
  }

  private epochIs(name: string, epoch: number): boolean {
    return this.epoch(name) === epoch;
  }

  private isCurrent(flow: Flow): boolean {
    return this.flows.get(flow.name) === flow && this.epochIs(flow.name, flow.epoch);
  }

  /** Starts sign-in and returns once the host browser was asked to open. */
  async start(input: McpOauthStartInput): Promise<McpOauthStatus> {
    const epoch = this.bump(input.name);
    this.cancel(input.name);
    this.outcome.delete(input.name);
    this.refreshFailed.delete(input.name);
    try {
      const metadata = await discoverAuthorizationServer(input.serverUrl, this.fetch);
      if (!this.epochIs(input.name, epoch)) return this.status(input.name);
      const { verifier, challenge } = createPkce();
      const state = randomState();
      await this.listen({
        name: input.name,
        epoch,
        serverUrl: input.serverUrl,
        state,
        prepare: async (redirectUri) => {
          const client = input.client ?? (await registerClient(metadata, redirectUri, this.fetch));
          return {
            client,
            url: buildAuthorizationUrl({
              metadata,
              client,
              redirectUri,
              state,
              challenge,
              resource: input.serverUrl,
              scope: input.scope,
            }),
          };
        },
        complete: async (code, redirectUri, client) => {
          const result = await exchangeCode({
            metadata,
            client,
            code,
            verifier,
            redirectUri,
            resource: input.serverUrl,
            fetch: this.fetch,
            now: this.now(),
          });
          return {
            serverUrl: input.serverUrl,
            tokenEndpoint: metadata.tokenEndpoint,
            clientId: client.clientId,
            ...(client.clientSecret ? { clientSecret: client.clientSecret } : {}),
            ...(client.authMethod ? { tokenAuthMethod: client.authMethod } : {}),
            ...(input.scope ? { scope: input.scope } : {}),
            accessToken: result.accessToken,
            ...(result.refreshToken ? { refreshToken: result.refreshToken } : {}),
            ...(result.expiresAt ? { expiresAt: result.expiresAt } : {}),
          };
        },
      });
      return { state: "pending" };
    } catch (error) {
      // A failure from a start that a newer start, disconnect or edit already replaced must not
      // cancel the current flow or publish a stale outcome.
      if (error instanceof SupersededFlow || !this.epochIs(input.name, epoch))
        return this.status(input.name);
      this.cancel(input.name);
      const code =
        error instanceof McpOauthError ||
        error instanceof McpOauthStoreError ||
        error instanceof McpOauthNetworkError
          ? error.code
          : "MCP_OAUTH_START_FAILED";
      const failed: McpOauthStatus = { state: "failed", code };
      this.outcome.set(input.name, failed);
      return failed;
    }
  }

  private async listen(input: {
    name: string;
    epoch: number;
    serverUrl: string;
    state: string;
    prepare: (redirectUri: string) => Promise<{ client: OauthClient; url: string }>;
    complete: (code: string, redirectUri: string, client: OauthClient) => Promise<McpOauthRecord>;
  }): Promise<Flow> {
    const { name, epoch, serverUrl, state } = input;
    let prepared: { client: OauthClient; url: string } | undefined;
    let flow: Flow | undefined;
    let used = false;
    const server = createServer((request, response) => {
      const respond = (status: number, message: string) => {
        if (response.headersSent || response.destroyed) return;
        response.writeHead(status, PAGE_HEADERS);
        response.end(`<!doctype html><meta charset="utf-8"><title>Amble</title><p>${message}</p>`);
      };
      const active = flow;
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      if (request.method !== "GET" || url.pathname !== "/callback" || used || !active || !prepared)
        return respond(404, "Not found.");
      const given = url.searchParams.get("state") ?? "";
      if (!same(given, state)) return respond(400, "This sign-in link is not valid.");
      used = true;
      const code = url.searchParams.get("code");
      if (url.searchParams.get("error") || !code) {
        respond(200, "Sign-in was cancelled. You can close this tab.");
        this.finish(active, { state: "failed", code: "MCP_OAUTH_DENIED" });
        return;
      }
      const address = active.server.address();
      const redirectUri =
        address && typeof address === "object" ? `http://127.0.0.1:${address.port}/callback` : "";
      const client = prepared.client;
      void (async () => {
        try {
          const record = await input.complete(code, redirectUri, client);
          // A disconnect, a newer start or a registry edit may have replaced this flow while the
          // token exchange was in flight. Never resurrect a token the owner just removed.
          if (!this.isCurrent(active)) {
            respond(410, "This sign-in was replaced or cancelled. Return to Amble to retry.");
            return;
          }
          await this.deps.store.set(name, record);
          respond(200, "Connected. You can close this tab and return to Amble.");
          this.finish(active, { state: "connected" });
        } catch (error) {
          const failure =
            error instanceof McpOauthError ||
            error instanceof McpOauthStoreError ||
            error instanceof McpOauthNetworkError
              ? error.code
              : "MCP_OAUTH_TOKEN_FAILED";
          if (!this.isCurrent(active)) {
            respond(410, "This sign-in was replaced or cancelled. Return to Amble to retry.");
            return;
          }
          respond(200, "Sign-in could not be completed. Return to Amble to retry.");
          this.finish(active, { state: "failed", code: failure });
        }
      })();
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address !== "object") {
      server.close();
      throw new McpOauthError("MCP_OAUTH_DISCOVERY_FAILED");
    }
    const created: Flow = {
      name,
      server,
      timer: setTimeout(() => {
        this.finish(created, { state: "failed", code: "MCP_OAUTH_EXPIRED" });
      }, this.deps.flowLifetimeMs ?? FLOW_LIFETIME_MS),
      serverUrl,
      epoch,
    };
    flow = created;
    created.timer.unref();
    if (!this.epochIs(name, epoch)) {
      server.close();
      throw new SupersededFlow();
    }
    const previous = this.flows.get(name);
    if (previous) this.cancelFlow(previous);
    this.flows.set(name, created);
    try {
      prepared = await input.prepare(`http://127.0.0.1:${address.port}/callback`);
      if (!this.isCurrent(created)) throw new SupersededFlow();
      await this.deps.openUrl(prepared.url);
    } catch (error) {
      this.cancelFlow(created);
      throw error;
    }
    return created;
  }

  private finish(flow: Flow, status: McpOauthStatus) {
    if (!this.isCurrent(flow)) return;
    this.cancelFlow(flow);
    this.outcome.set(flow.name, status);
    this.notify();
  }

  /** Called after a sign-in finishes, a token is refreshed or a server is disconnected. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private notify() {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // A listener failure must not break sign-in.
      }
    }
  }

  private cancelFlow(flow: Flow) {
    clearTimeout(flow.timer);
    // Stop accepting; a response already being written finishes (connection: close).
    flow.server.close();
    flow.server.closeIdleConnections();
    if (this.flows.get(flow.name) === flow) this.flows.delete(flow.name);
  }

  private cancel(name: string) {
    const flow = this.flows.get(name);
    if (flow) this.cancelFlow(flow);
  }

  private remoteUrl(server: { type: string; url?: string } | undefined): string | undefined {
    return server && (server.type === "http" || server.type === "sse") ? server.url : undefined;
  }

  /**
   * Delete tokens and retire flows whose saved entry was removed, became local, or now names a
   * different URL (ADR-0150 item 3). The launch copy also checks the URL before every use; this
   * keeps the store free of orphaned credentials after a restart.
   */
  async reconcile(
    servers: Readonly<Record<string, { type: string; url?: string }>>,
  ): Promise<boolean> {
    let changed = false;
    const names = await this.deps.store.names().catch(() => [] as string[]);
    for (const name of names) {
      const url = this.remoteUrl(servers[name]);
      const record = url === undefined ? null : await this.deps.store.get(name).catch(() => null);
      if (record && record.serverUrl === url) continue;
      this.bump(name);
      this.cancel(name);
      this.outcome.delete(name);
      this.refreshFailed.delete(name);
      this.refreshing.delete(name);
      await this.deps.store.delete(name).catch(() => undefined);
      changed = true;
    }
    for (const flow of this.flows.values()) {
      if (this.remoteUrl(servers[flow.name]) === flow.serverUrl) continue;
      this.bump(flow.name);
      this.cancelFlow(flow);
      this.outcome.delete(flow.name);
      changed = true;
    }
    return changed;
  }

  /**
   * The OAuth client already saved for this server name, for a host-owned reconnect or access
   * change. Only the client registration is returned; tokens stay in the store.
   */
  async storedClient(name: string): Promise<OauthClient | null> {
    const record = await this.deps.store.get(name).catch(() => null);
    if (!record) return null;
    return {
      clientId: record.clientId,
      ...(record.clientSecret ? { clientSecret: record.clientSecret } : {}),
      ...(record.tokenAuthMethod ? { authMethod: record.tokenAuthMethod } : {}),
    };
  }

  async status(name: string, serverUrl?: string): Promise<McpOauthStatus> {
    if (this.flows.has(name)) return { state: "pending" };
    const record = await this.deps.store.get(name);
    if (record) {
      // A saved URL that no longer matches the token's server must not read as connected.
      if (serverUrl !== undefined && record.serverUrl !== serverUrl)
        return { state: "needs-sign-in" };
      if (this.refreshFailed.has(name)) return { state: "needs-sign-in" };
      if (record.expiresAt && record.expiresAt <= this.now() && !record.refreshToken)
        return { state: "needs-sign-in" };
      return {
        state: "connected",
        ...(record.expiresAt ? { expiresAt: record.expiresAt } : {}),
        ...(record.scope ? { scope: record.scope } : {}),
      };
    }
    return this.outcome.get(name) ?? { state: "disconnected" };
  }

  /** Deletes the token and invalidates any flow still waiting for a callback. */
  async disconnect(name: string): Promise<void> {
    this.bump(name);
    this.cancel(name);
    this.outcome.delete(name);
    this.refreshFailed.delete(name);
    this.refreshing.delete(name);
    await this.deps.store.delete(name);
    this.notify();
  }

  /**
   * The Authorization header for a server, refreshed when close to expiry. Null means the
   * owner must sign in again; the stored record is kept so the entry stays visible.
   *
   * Passing `serverUrl` (the saved registry URL) refuses a token issued for another server,
   * which is what stops a re-pointed or re-created entry from inheriting an old token.
   */
  async authorizationHeader(
    name: string,
    lookaheadMs = REFRESH_SKEW_MS,
    serverUrl?: string,
  ): Promise<string | null> {
    let record = await this.deps.store.get(name);
    if (!record) return null;
    if (serverUrl !== undefined && record.serverUrl !== serverUrl) return null;
    if (!BEARER_TOKEN.test(record.accessToken)) return null;
    // A failed refresh is not retried silently; the owner signs in again (ADR-0150 item 7).
    if (this.refreshFailed.has(name)) return null;
    if (record.expiresAt && record.expiresAt - lookaheadMs <= this.now()) {
      let pending = this.refreshing.get(name);
      if (!pending) {
        const current = record;
        const epoch = this.epoch(name);
        pending = refreshRecord(current, this.fetch, this.now()).then(async (next) => {
          // A disconnect or registry edit retired this record while the refresh was in flight.
          if (!this.epochIs(name, epoch)) throw new McpOauthError("MCP_OAUTH_TOKEN_FAILED");
          await this.deps.store.set(name, next);
          this.refreshFailed.delete(name);
          this.notify();
          return next;
        });
        this.refreshing.set(name, pending);
        const clear = () => this.refreshing.delete(name);
        pending.then(clear, clear);
      }
      try {
        record = await pending;
      } catch {
        this.refreshFailed.add(name);
        return null;
      }
    }
    return `Bearer ${record.accessToken}`;
  }

  /**
   * Current Authorization headers for every connected server, refreshing tokens that expire
   * within `lookaheadMs`. Names that need a new sign-in are omitted.
   */
  async authorizationHeaders(
    servers: readonly { name: string; url: string }[],
    lookaheadMs = REFRESH_SKEW_MS,
  ): Promise<Record<string, string>> {
    const headers: Record<string, string> = {};
    for (const { name, url } of servers) {
      const header = await this.authorizationHeader(name, lookaheadMs, url).catch(() => null);
      if (header) headers[name] = header;
    }
    return headers;
  }

  dispose() {
    for (const name of this.flows.keys()) this.cancel(name);
  }
}
