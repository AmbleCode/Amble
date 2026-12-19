import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import { CONNECTOR_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type {
  ConnectorAccess,
  ConnectorAccountSummary,
  ConnectorAgentApp,
  ConnectorAuthKind,
  ConnectorDefinition,
  ConnectorRow,
  ConnectorToolSummary,
} from "@getpaseo/protocol/connectors";
import type { McpRegistryWrite, McpRegistryWriteResult } from "../../mcp/mcp-servers/index.js";
import type {
  McpOauthService,
  McpOauthStartInput,
  McpOauthStatus,
} from "../../mcp/mcp-oauth/index.js";
import { guardedFetch } from "../../mcp/mcp-oauth/index.js";
import {
  CONNECTORS,
  connectorAccessModes,
  connectorEndpointUrl,
  connectorReadOnlyVariant,
  connectorScopes,
  findConnector,
  isConnectorAddress,
  isConnectorListed,
  isSafeConnectorUrl,
} from "./catalog.js";
import type { ConnectorAccountRecord, ConnectorAccountStore } from "./store.js";
import {
  ConnectorToolsError,
  readConnectorTools,
  summarizeConnectorTools,
  type ConnectorToolLister,
} from "./tools.js";
import {
  agentAppsFor,
  connectorAgentLaunchPort,
  credentialDigest,
  type ConnectorAgentManagerView,
  type ConnectorExpectedCredential,
} from "./agent-apps.js";

const codes = CONNECTOR_DIAGNOSTIC_CODES;

export class ConnectorsError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ConnectorsError";
  }
}

export type ConnectorsFetch = (
  input: string,
  init: { method: string; headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number }>;

export interface ConnectorsRegistryPort {
  read(): McpServerRegistry;
  write(write: McpRegistryWrite): McpRegistryWriteResult;
}

export interface ConnectorsServiceDeps {
  accounts: ConnectorAccountStore;
  registry: ConnectorsRegistryPort;
  /** Absent when the host cannot sign in to remote servers; OAuth connectors then fail closed. */
  oauth?: Pick<McpOauthService, "start" | "status" | "disconnect" | "authorizationHeader"> &
    Partial<Pick<McpOauthService, "storedClient">>;
  /** Injected in tests. The default is the ADR-0150 guarded fetch (https, pinned address). */
  fetch?: ConnectorsFetch;
  now?: () => number;
  /** The agent manager's captured launches (ADR-0333). Absent: agent apps are unavailable. */
  agents?: ConnectorAgentManagerView;
  /** Injected in tests. The default is the reviewed `tools/list` reader (ADR-0334). */
  listTools?: ConnectorToolLister;
}

export interface ConnectorConnectInput {
  connectorId: string;
  key?: string;
  clientId?: string;
  clientSecret?: string;
  access?: ConnectorAccess;
}

export interface ConnectorActionResult {
  account: ConnectorAccountSummary;
  diagnostic?: string;
  ok: boolean;
}

/** The registry name this feature owns. A user's hand-registered server is never reused. */
export function managedServerName(connectorId: string): string {
  return `amble-connector-${connectorId}`;
}

/**
 * True while this computer still holds a server entry or a key for the app. A hidden app stays
 * listed and reconnectable for exactly that long.
 */
function holdsConnection(record: ConnectorAccountRecord | null): boolean {
  return Boolean(record?.managedServerName || record?.key);
}

function keyHeaderName(definition: ConnectorDefinition): "Authorization" | "x-api-key" {
  return definition.apiKey?.header === "x-api-key" ? "x-api-key" : "Authorization";
}

function headerValue(definition: ConnectorDefinition, key: string): string {
  return definition.apiKey?.header === "x-api-key" ? key : `Bearer ${key}`;
}

/**
 * Host-owned connector lifecycle (ADR-0161). Owner authorization is checked before every call by
 * the RPC layer; this service additionally trusts no request field except the connector id and,
 * for connect, an Owner-entered secret. Endpoints, headers and scopes come from the catalogue.
 */
export class ConnectorsService {
  private readonly now: () => number;
  private readonly fetch: ConnectorsFetch;
  private readonly listTools: ConnectorToolLister;
  private toolListings = 0;

  constructor(private readonly deps: ConnectorsServiceDeps) {
    this.now = deps.now ?? Date.now;
    this.fetch = deps.fetch ?? (guardedFetch as unknown as ConnectorsFetch);
    this.listTools = deps.listTools ?? readConnectorTools;
  }

  /** The listed apps, and any hidden app this computer still holds a connection to. */
  async catalog(): Promise<ConnectorRow[]> {
    const records = await this.deps.accounts.all();
    const rows: ConnectorRow[] = [];
    for (const definition of CONNECTORS) {
      const record = records[definition.id] ?? null;
      if (!isConnectorListed(definition.id) && !holdsConnection(record)) continue;
      rows.push({
        definition: { ...definition, accessModes: connectorAccessModes(definition) },
        account: await this.summary(definition, record),
      });
    }
    return rows;
  }

  /**
   * The connected apps, and whether one agent's running conversation has each (ADR-0333). Only
   * an app whose own registry entry is still present counts; nothing is started or reloaded.
   */
  async agentApps(agentId: string): Promise<ConnectorAgentApp[]> {
    if (!this.deps.agents) throw new ConnectorsError(codes.UNAVAILABLE);
    const port = connectorAgentLaunchPort(this.deps.agents);
    const records = await this.deps.accounts.all();
    const registry = this.deps.registry.read();
    const connected: {
      connectorId: string;
      name: string;
      serverName: string;
      expected?: ConnectorExpectedCredential;
    }[] = [];
    for (const record of Object.values(records)) {
      const definition = findConnector(record.connectorId);
      const serverName = record.managedServerName;
      const entry = serverName ? registry[serverName] : undefined;
      if (!definition || !serverName || !entry) continue;
      if ((await this.summary(definition, record)).state !== "connected") continue;
      const expected = await this.expectedCredential(definition, record, serverName, entry);
      // An account that should carry a credential but has none usable is not offered.
      if (expected === null) continue;
      connected.push({
        connectorId: definition.id,
        name: definition.name,
        serverName,
        ...(expected ? { expected } : {}),
      });
    }
    connected.sort((left, right) => left.name.localeCompare(right.name));
    return agentAppsFor({ agentId, connected, port });
  }

  /**
   * The credential a launch made now would carry for this app, as a header name and digest
   * (ADR-0333). Key apps: the header in the app's own registry entry. OAuth apps: the host's
   * stored token, read without a refresh or any network request; the host's refresh timer keeps
   * it current. Undefined when the app uses no credential; null when it should and has none.
   */
  private async expectedCredential(
    definition: ConnectorDefinition,
    record: ConnectorAccountRecord,
    serverName: string,
    entry: McpServerRegistry[string],
  ): Promise<ConnectorExpectedCredential | null | undefined> {
    if (entry.type !== "http" && entry.type !== "sse") return null;
    if (record.authKind === "oauth2") {
      const header = await this.deps.oauth
        ?.authorizationHeader(serverName, Number.NEGATIVE_INFINITY, entry.url)
        .catch(() => null);
      return header ? { header: "Authorization", digest: credentialDigest(header) } : null;
    }
    if (record.authKind === "api-key" || record.authKind === "bearer-token") {
      const header = keyHeaderName(definition);
      const value = Object.entries(entry.headers ?? {}).find(
        ([name]) => name.toLowerCase() === header.toLowerCase(),
      )?.[1];
      return value ? { header, digest: credentialDigest(value) } : null;
    }
    return undefined;
  }

  /**
   * The tools one connected app's server reports (ADR-0334): names, titles and one-line
   * descriptions. Listing only; no tool is called and no approval changes. The saved key or
   * sign-in is used as the agent would use it and never returned.
   */
  async tools(connectorId: string): Promise<{ tools: ConnectorToolSummary[]; partial: boolean }> {
    const definition = this.definition(connectorId);
    const record = await this.requireRecord(connectorId);
    const name = record.managedServerName;
    if (!name || (await this.summary(definition, record)).state !== "connected")
      throw new ConnectorsError(codes.NOT_CONNECTED);
    const entry = this.deps.registry.read()[name];
    if (!entry || (entry.type !== "http" && entry.type !== "sse"))
      throw new ConnectorsError(codes.NOT_CONNECTED);
    if (!isConnectorAddress(definition, entry.url))
      throw new ConnectorsError(codes.SERVER_CONFLICT);
    // The reviewed reader speaks streamable HTTP only.
    if (entry.type !== "http") throw new ConnectorToolsError(codes.TOOLS_UNSUPPORTED);
    const headers: Record<string, string> = { ...entry.headers };
    if (record.authKind === "oauth2") {
      const header = await this.deps.oauth?.authorizationHeader(name, undefined, entry.url);
      if (!header) throw new ConnectorToolsError(codes.TOOLS_AUTHENTICATION);
      headers.Authorization = header;
    }
    if (this.toolListings >= 2) throw new ConnectorToolsError(codes.TOOLS_LIMIT);
    this.toolListings += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const result = await this.listTools({ url: entry.url, headers }, controller.signal);
      return summarizeConnectorTools({ ...result, secrets: Object.values(headers) });
    } finally {
      clearTimeout(timer);
      controller.abort();
      this.toolListings -= 1;
    }
  }

  async connect(input: ConnectorConnectInput): Promise<ConnectorActionResult> {
    const definition = this.definition(input.connectorId);
    const previous = await this.deps.accounts.get(definition.id);
    // A hidden app takes no new connection; a saved one can still sign in or replace its key.
    if (!isConnectorListed(definition.id) && !holdsConnection(previous))
      throw new ConnectorsError(codes.UNAVAILABLE);
    this.assertExecutable(definition);
    const access = input.access ?? "read-write";
    if (access === "read-only" && !connectorReadOnlyVariant(definition))
      throw new ConnectorsError(codes.READ_ONLY_UNSUPPORTED);
    if (input.key !== undefined) return this.connectWithKey(definition, input.key, access);
    // Changing a saved key connection's access reuses the host-held key; nothing is returned.
    if (input.access !== undefined && previous?.key)
      return this.connectWithKey(definition, previous.key, access);
    if (!definition.authKinds.includes("oauth2")) throw new ConnectorsError(codes.KEY_REQUIRED);
    return this.connectWithOauth(definition, input, access);
  }

  async test(connectorId: string): Promise<ConnectorActionResult> {
    const definition = this.definition(connectorId);
    const record = await this.requireRecord(connectorId);
    if (record.authKind === "oauth2") {
      const status = await this.oauthStatus(definition, record);
      const verified = status.state === "connected";
      const next: ConnectorAccountRecord = {
        ...record,
        state: status.state === "disconnected" ? "not-connected" : status.state,
        verified,
        lastTestedAt: this.now(),
      };
      await this.deps.accounts.set(next);
      return {
        account: await this.summary(definition, next),
        ok: verified,
        ...(verified ? {} : { diagnostic: this.oauthDiagnostic(status) }),
      };
    }
    if (!record.key) throw new ConnectorsError(codes.NOT_CONNECTED);
    const testUrl = definition.apiKey?.testUrl ?? null;
    if (!testUrl) {
      const next = { ...record, lastTestedAt: this.now() };
      await this.deps.accounts.set(next);
      return {
        account: await this.summary(definition, next),
        ok: true,
        diagnostic: codes.TEST_UNSUPPORTED,
      };
    }
    let verified = false;
    let diagnostic: string | undefined;
    try {
      const response = await this.fetch(testUrl, {
        method: "GET",
        headers: { [keyHeaderName(definition)]: headerValue(definition, record.key) },
      });
      verified = response.ok;
      if (!verified) diagnostic = codes.TEST_FAILED;
    } catch {
      diagnostic = codes.TEST_FAILED;
    }
    // A documented test that failed is a failed account, not a connected one that happens to
    // be untested. A vendor with no test address keeps the saved state and says so.
    const next: ConnectorAccountRecord = {
      ...record,
      ...(verified ? {} : { state: "failed" }),
      verified,
      lastTestedAt: this.now(),
    };
    await this.deps.accounts.set(next);
    return {
      account: await this.summary(definition, next),
      ok: verified,
      ...(diagnostic ? { diagnostic } : {}),
    };
  }

  /** Force an OAuth refresh now. Key-auth accounts have nothing to refresh. */
  async refresh(connectorId: string): Promise<ConnectorActionResult> {
    const definition = this.definition(connectorId);
    const record = await this.requireRecord(connectorId);
    if (record.authKind !== "oauth2") {
      const next = { ...record, lastTestedAt: this.now() };
      await this.deps.accounts.set(next);
      return {
        account: await this.summary(definition, next),
        ok: record.state === "connected",
        diagnostic: codes.TEST_UNSUPPORTED,
      };
    }
    const oauth = this.deps.oauth;
    const name = record.managedServerName;
    if (!oauth || !name) throw new ConnectorsError(codes.OAUTH_UNAVAILABLE);
    // A long lookahead forces the ordinary refresh path; the token never leaves the host.
    const header = await oauth.authorizationHeader(name, 365 * 24 * 60 * 60_000);
    const status = await oauth.status(name);
    const next: ConnectorAccountRecord = {
      ...record,
      state: status.state === "disconnected" ? "not-connected" : status.state,
      verified: header !== null && status.state === "connected",
      lastTestedAt: this.now(),
    };
    await this.deps.accounts.set(next);
    return {
      account: await this.summary(definition, next),
      ok: next.verified,
      ...(next.verified ? {} : { diagnostic: this.oauthDiagnostic(status) }),
    };
  }

  /** Ends the session and deletes every token/key this host holds for the connector. */
  async disconnect(connectorId: string): Promise<ConnectorActionResult> {
    const definition = this.definition(connectorId);
    const record = await this.requireRecord(connectorId);
    if (record.authKind === "oauth2" && record.managedServerName && this.deps.oauth) {
      await this.deps.oauth.disconnect(record.managedServerName);
    }
    this.removeManagedServer(record, definition);
    const next: ConnectorAccountRecord = {
      connectorId,
      authKind: record.authKind,
      state: "not-connected",
      connectedAt: record.connectedAt,
      verified: false,
    };
    await this.deps.accounts.set(next);
    return { account: await this.summary(definition, next), ok: true };
  }

  /** Disconnect and forget the account record entirely. */
  async delete(connectorId: string): Promise<ConnectorActionResult> {
    const definition = this.definition(connectorId);
    const record = await this.deps.accounts.get(connectorId);
    if (record) {
      if (record.authKind === "oauth2" && record.managedServerName && this.deps.oauth) {
        await this.deps.oauth.disconnect(record.managedServerName).catch(() => undefined);
      }
      this.removeManagedServer(record, definition);
      await this.deps.accounts.delete(connectorId);
    }
    return {
      account: {
        connectorId,
        state: "not-connected",
        verified: false,
        keySaved: false,
        managedServer: false,
      },
      ok: true,
    };
  }

  private definition(id: string): ConnectorDefinition {
    const definition = findConnector(id);
    if (!definition) throw new ConnectorsError(codes.UNKNOWN_CONNECTOR);
    return definition;
  }

  private assertExecutable(definition: ConnectorDefinition): void {
    if (definition.endpoint.kind !== "mcp") throw new ConnectorsError(codes.UNAVAILABLE);
    if (!isSafeConnectorUrl(definition.endpoint.url)) throw new ConnectorsError(codes.URL_UNSAFE);
  }

  private async connectWithOauth(
    definition: ConnectorDefinition,
    input: ConnectorConnectInput,
    access: ConnectorAccess,
  ): Promise<ConnectorActionResult> {
    const oauth = this.deps.oauth;
    if (!oauth) throw new ConnectorsError(codes.OAUTH_UNAVAILABLE);
    const serverUrl = connectorEndpointUrl(definition, access);
    if (serverUrl === null) throw new ConnectorsError(codes.UNAVAILABLE);
    const scopes = connectorScopes(definition, access);
    const name = managedServerName(definition.id);
    const previous = await this.deps.accounts.get(definition.id);
    let client: McpOauthStartInput["client"] | null = null;
    if (input.clientId) {
      client = {
        clientId: input.clientId,
        ...(input.clientSecret ? { clientSecret: input.clientSecret } : {}),
      };
    } else if (previous) {
      client = (await oauth.storedClient?.(name).catch(() => null)) ?? null;
    }
    if (definition.requiresOwnOAuthClient && !client)
      throw new ConnectorsError(codes.OAUTH_CLIENT_REQUIRED);
    // A different access mode asks for a different grant; never keep a broader saved token.
    if (previous && (previous.access ?? "read-write") !== access) {
      await oauth.disconnect(name);
    }
    this.ensureManagedServer(definition, name, undefined, undefined, access);
    let status: McpOauthStatus;
    try {
      status = await oauth.start({
        name,
        serverUrl,
        ...(scopes.length ? { scope: scopes.join(" ") } : {}),
        ...(client ? { client } : {}),
      });
    } catch (error) {
      if (!previous?.managedServerName) this.deps.registry.write({ removeServers: [name] });
      throw error;
    }
    const record: ConnectorAccountRecord = {
      connectorId: definition.id,
      authKind: "oauth2",
      state: status.state === "disconnected" ? "pending" : status.state,
      connectedAt: this.now(),
      verified: status.state === "connected",
      managedServerName: name,
      access,
    };
    await this.deps.accounts.set(record);
    return {
      account: await this.summary(definition, record),
      ok: status.state !== "failed",
      ...(status.state === "failed" ? { diagnostic: this.oauthDiagnostic(status) } : {}),
    };
  }

  private async connectWithKey(
    definition: ConnectorDefinition,
    key: string,
    access: ConnectorAccess,
  ): Promise<ConnectorActionResult> {
    const trimmed = key.trim();
    if (!trimmed) throw new ConnectorsError(codes.KEY_REQUIRED);
    if (!definition.apiKey?.header) throw new ConnectorsError(codes.AUTH_UNSUPPORTED);
    const keyKind: ConnectorAuthKind =
      definition.apiKey.header === "x-api-key" ? "api-key" : "bearer-token";
    if (!definition.authKinds.includes("api-key") && !definition.authKinds.includes("bearer-token"))
      throw new ConnectorsError(codes.AUTH_UNSUPPORTED);
    if (definition.endpoint.kind !== "mcp") throw new ConnectorsError(codes.UNAVAILABLE);
    const name = managedServerName(definition.id);
    const previous = await this.deps.accounts.get(definition.id);
    if (previous?.authKind === "oauth2" && this.deps.oauth) {
      await this.deps.oauth.disconnect(name).catch(() => undefined);
    }
    const record: ConnectorAccountRecord = {
      connectorId: definition.id,
      authKind: keyKind,
      state: "connected",
      connectedAt: previous?.connectedAt ?? this.now(),
      verified: false,
      managedServerName: name,
      key: trimmed,
      access,
    };
    this.ensureManagedServer(definition, name, record.key, record.authKind, access);
    await this.deps.accounts.set(record);
    return { account: await this.summary(definition, record), ok: true };
  }

  /**
   * Create or update only this feature's registry entry. A same-named entry this feature did not
   * create is a conflict, so a hand-registered server is never overwritten (ADR-0161).
   */
  private ensureManagedServer(
    definition: ConnectorDefinition,
    name: string,
    key?: string,
    authKind?: ConnectorAuthKind,
    access: ConnectorAccess = "read-write",
  ): void {
    if (definition.endpoint.kind !== "mcp") throw new ConnectorsError(codes.UNAVAILABLE);
    const serverUrl = connectorEndpointUrl(definition, access);
    if (serverUrl === null) throw new ConnectorsError(codes.UNAVAILABLE);
    const registry = this.deps.registry.read();
    const existing = registry[name];
    if (existing) {
      const existingUrl = existing.type === "http" || existing.type === "sse" ? existing.url : null;
      if (!isConnectorAddress(definition, existingUrl))
        throw new ConnectorsError(codes.SERVER_CONFLICT);
    }
    let resolvedHeaders: Record<string, string> | undefined;
    if (key && authKind) {
      resolvedHeaders = { [keyHeaderName(definition)]: headerValue(definition, key) };
    } else if (existing && (existing.type === "http" || existing.type === "sse")) {
      resolvedHeaders = existing.headers;
    }
    const result = this.deps.registry.write({
      servers: {
        [name]: {
          type: definition.endpoint.transport,
          url: serverUrl,
          ...(resolvedHeaders ? { headers: resolvedHeaders } : {}),
          alwaysLoad: false,
        },
      },
    });
    if (!result.ok) throw new ConnectorsError(codes.REGISTRY_WRITE_FAILED);
  }

  private removeManagedServer(
    record: ConnectorAccountRecord,
    definition: ConnectorDefinition,
  ): void {
    if (!record.managedServerName) return;
    const existing = this.deps.registry.read()[record.managedServerName];
    // Never delete an entry the Owner has since edited to another address.
    if (
      existing &&
      (existing.type === "http" || existing.type === "sse") &&
      !isConnectorAddress(definition, existing.url)
    )
      return;
    this.deps.registry.write({ removeServers: [record.managedServerName] });
  }

  private async requireRecord(connectorId: string): Promise<ConnectorAccountRecord> {
    const record = await this.deps.accounts.get(connectorId);
    if (!record) throw new ConnectorsError(codes.NOT_CONNECTED);
    return record;
  }

  private async oauthStatus(
    definition: ConnectorDefinition,
    record: ConnectorAccountRecord,
  ): Promise<McpOauthStatus> {
    if (!this.deps.oauth || !record.managedServerName)
      return { state: "failed", code: codes.OAUTH_UNAVAILABLE };
    if (!definition.authKinds.includes("oauth2"))
      return { state: "failed", code: codes.AUTH_UNSUPPORTED };
    return this.deps.oauth.status(record.managedServerName);
  }

  private oauthDiagnostic(status: McpOauthStatus): string {
    switch (status.state) {
      case "failed":
        return status.code;
      case "pending":
        return codes.OAUTH_FAILED;
      case "needs-sign-in":
        return codes.OAUTH_FAILED;
      case "disconnected":
        return codes.NOT_CONNECTED;
      case "connected":
        return codes.OAUTH_FAILED;
    }
  }

  private async summary(
    definition: ConnectorDefinition,
    record: ConnectorAccountRecord | null,
  ): Promise<ConnectorAccountSummary> {
    if (!record) {
      return {
        connectorId: definition.id,
        state: "not-connected",
        verified: false,
        keySaved: false,
        managedServer: false,
      };
    }
    let state = record.state;
    let verified = record.verified;
    if (record.authKind === "oauth2" && record.managedServerName && this.deps.oauth) {
      const status = await this.deps.oauth
        .status(record.managedServerName)
        .catch(() => ({ state: "failed" as const }));
      state = status.state === "disconnected" ? "not-connected" : status.state;
      verified = status.state === "connected";
    }
    return {
      connectorId: definition.id,
      state,
      ...(record.authKind ? { authKind: record.authKind } : {}),
      ...(record.connectedAt ? { connectedAt: record.connectedAt } : {}),
      ...(record.lastTestedAt ? { lastTestedAt: record.lastTestedAt } : {}),
      ...(record.access ? { access: record.access } : {}),
      verified,
      keySaved: Boolean(record.key),
      managedServer: Boolean(record.managedServerName),
    };
  }
}
