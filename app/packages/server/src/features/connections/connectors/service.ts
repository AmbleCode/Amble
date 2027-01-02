import { randomBytes } from "node:crypto";
import type { McpServerRegistry } from "@getpaseo/protocol/mcp-registry";
import { CONNECTOR_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type {
  ConnectorAccountItem,
  ConnectorAccountSummary,
  ConnectorAgentApp,
  ConnectorAuthKind,
  ConnectorAvailabilityFileState,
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
  findConnector,
  isConnectorAddress,
  isConnectorListed,
  isSafeConnectorUrl,
} from "./catalog.js";
import { deviceSignInFromEnv, type DeviceSignInLookup } from "./device-sign-in.js";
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
import { getAgentConnectorAvailability, setAgentConnectorAvailability } from "./availability.js";

const DEFAULT_ACCOUNT_ID = "default";
const MAX_EXTRA_ACCOUNTS = 9;
const SAFE_ACCOUNT_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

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
    Partial<Pick<McpOauthService, "hasClient" | "startDevice" | "devicePrompt">>;
  /** Injected in tests. The default reads Amble's own registrations. */
  deviceSignIn?: DeviceSignInLookup;
  /** Injected in tests. The default is the ADR-0150 guarded fetch (https, pinned address). */
  fetch?: ConnectorsFetch;
  now?: () => number;
  /** Whether the plan lets this computer connect a new app. */
  planAllows?: () => boolean;
  /** The agent manager's captured launches (ADR-0333). Absent: agent apps are unavailable. */
  agents?: ConnectorAgentManagerView;
  /** Injected in tests. The default is the reviewed `tools/list` reader (ADR-0334). */
  listTools?: ConnectorToolLister;
  /** Host Amble home for per-agent connector availability persistence. */
  home?: string;
}

export interface ConnectorConnectInput {
  connectorId: string;
  key?: string;
  clientId?: string;
  clientSecret?: string;
  /** A fixed loopback port for the sign-in return address; absent means a free port. */
  callbackPort?: number;
  /** Sign in with the client this host kept, instead of a typed one. */
  reuseClient?: boolean;
  /** Sign in with a short code against Amble's own app registration. */
  deviceSignIn?: boolean;
  /** Target a specific saved account id; absent targets the default slot. */
  accountId?: string;
  /** Optional non-secret display label (e.g. "Work"). */
  accountLabel?: string;
  /** When true on connect, creates an additional account slot instead of replacing default. */
  addAccount?: boolean;
}

export interface ConnectorActionResult {
  account: ConnectorAccountSummary;
  diagnostic?: string;
  ok: boolean;
}

export interface ConnectorAgentAvailabilityResult {
  agentId: string;
  enforceable: boolean;
  reason?: "unsupported_provider" | "withheld" | "unknown_agent";
  disabledConnectorIds: string[];
  fileState: ConnectorAvailabilityFileState;
  diagnostic?: string;
}

/** The registry name this feature owns. A user's hand-registered server is never reused. */
export function managedServerName(connectorId: string, accountId?: string): string {
  if (!accountId || accountId === DEFAULT_ACCOUNT_ID) return `amble-connector-${connectorId}`;
  return `amble-connector-${connectorId}--${accountId}`;
}

function normalizeAccountId(accountId?: string): string {
  const trimmed = accountId?.trim();
  if (!trimmed || trimmed === DEFAULT_ACCOUNT_ID) return DEFAULT_ACCOUNT_ID;
  if (!SAFE_ACCOUNT_ID.test(trimmed)) throw new ConnectorsError(codes.INVALID_REQUEST);
  return trimmed;
}

function normalizeLabel(label?: string): string | undefined {
  const trimmed = label?.replace(/\s+/g, " ").trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 80);
}

function newAccountId(): string {
  return `acc-${randomBytes(4).toString("hex")}`;
}

/** True while a single account slot holds a server entry or a key. */
function slotHoldsConnection(record: ConnectorAccountRecord | null): boolean {
  return Boolean(record?.managedServerName || record?.key);
}

/**
 * True while this computer still holds a server entry or a key for the app (default or any extra
 * account). A hidden app stays listed and reconnectable for exactly that long.
 */
function holdsConnection(record: ConnectorAccountRecord | null): boolean {
  if (!record) return false;
  if (slotHoldsConnection(record)) return true;
  return Boolean(record.extraAccounts?.some(slotHoldsConnection));
}

function listSlots(record: ConnectorAccountRecord | null): ConnectorAccountRecord[] {
  if (!record) return [];
  const slots: ConnectorAccountRecord[] = [];
  if (
    record.accountId ||
    record.managedServerName ||
    record.key ||
    record.state !== "not-connected" ||
    !record.extraAccounts?.length
  ) {
    slots.push({
      ...record,
      extraAccounts: undefined,
      accountId: record.accountId ?? DEFAULT_ACCOUNT_ID,
    });
  }
  for (const extra of record.extraAccounts ?? []) {
    slots.push({
      ...extra,
      extraAccounts: undefined,
      accountId: extra.accountId ?? DEFAULT_ACCOUNT_ID,
    });
  }
  return slots;
}

function findSlot(
  record: ConnectorAccountRecord | null,
  accountId: string,
): ConnectorAccountRecord | null {
  if (!record) return null;
  if (accountId === DEFAULT_ACCOUNT_ID) {
    const slot: ConnectorAccountRecord = {
      ...record,
      extraAccounts: undefined,
      accountId: DEFAULT_ACCOUNT_ID,
    };
    return slot;
  }
  return record.extraAccounts?.find((entry) => entry.accountId === accountId) ?? null;
}

function saveSlot(
  existing: ConnectorAccountRecord | null,
  accountId: string,
  slot: ConnectorAccountRecord,
): ConnectorAccountRecord {
  const cleanSlot: ConnectorAccountRecord = {
    ...slot,
    accountId: accountId === DEFAULT_ACCOUNT_ID ? undefined : accountId,
    extraAccounts: undefined,
  };
  if (accountId === DEFAULT_ACCOUNT_ID) {
    const extras = existing?.extraAccounts;
    return {
      ...cleanSlot,
      ...(extras && extras.length > 0 ? { extraAccounts: extras } : {}),
    };
  }
  const extras = [...(existing?.extraAccounts ?? [])];
  const index = extras.findIndex((entry) => entry.accountId === accountId);
  if (index >= 0) extras[index] = cleanSlot;
  else {
    if (extras.length >= MAX_EXTRA_ACCOUNTS) throw new ConnectorsError(codes.UNAVAILABLE);
    extras.push(cleanSlot);
  }
  const base: ConnectorAccountRecord = existing
    ? { ...existing, extraAccounts: extras }
    : {
        connectorId: slot.connectorId,
        authKind: slot.authKind,
        state: "not-connected",
        connectedAt: slot.connectedAt,
        verified: false,
        extraAccounts: extras,
      };
  return base;
}

function deleteSlot(
  existing: ConnectorAccountRecord,
  accountId: string,
): ConnectorAccountRecord | null {
  if (accountId === DEFAULT_ACCOUNT_ID) {
    const extras = existing.extraAccounts ?? [];
    if (extras.length === 0) return null;
    // Promote the first extra account into the record's top-level summary only on read;
    // keep its own accountId & managedServerName untouched so its tokens remain valid!
    return {
      connectorId: existing.connectorId,
      authKind: existing.authKind,
      state: "not-connected",
      connectedAt: existing.connectedAt,
      verified: false,
      extraAccounts: extras,
    };
  }
  const extras = (existing.extraAccounts ?? []).filter((entry) => entry.accountId !== accountId);
  const defaultHasAnything = Boolean(
    existing.managedServerName || existing.key || existing.state !== "not-connected",
  );
  if (extras.length === 0 && !defaultHasAnything) return null;
  return {
    ...existing,
    ...(extras.length > 0 ? { extraAccounts: extras } : { extraAccounts: undefined }),
  };
}

function keyHeaderName(definition: ConnectorDefinition): "Authorization" | "x-api-key" {
  return definition.apiKey?.header === "x-api-key" ? "x-api-key" : "Authorization";
}

function headerValue(definition: ConnectorDefinition, key: string): string {
  return definition.apiKey?.header === "x-api-key" ? key : `Bearer ${key}`;
}

/** What the OAuth service is asked to start; endpoint and scopes come from the catalogue only. */
function oauthStartInput(
  name: string,
  serverUrl: string,
  scopes: readonly string[],
  input: ConnectorConnectInput,
  reuse: boolean,
): McpOauthStartInput {
  const start: McpOauthStartInput = { name, serverUrl };
  if (scopes.length) start.scope = scopes.join(" ");
  if (input.callbackPort !== undefined) start.callbackPort = input.callbackPort;
  if (reuse) start.reuseClient = true;
  if (input.clientId) {
    start.client = { clientId: input.clientId };
    if (input.clientSecret) start.client.clientSecret = input.clientSecret;
  }
  return start;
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
  private readonly deviceSignIn: DeviceSignInLookup;
  private toolListings = 0;

  constructor(private readonly deps: ConnectorsServiceDeps) {
    this.now = deps.now ?? Date.now;
    this.fetch = deps.fetch ?? (guardedFetch as unknown as ConnectorsFetch);
    this.listTools = deps.listTools ?? readConnectorTools;
    this.deviceSignIn = deps.deviceSignIn ?? deviceSignInFromEnv(process.env);
  }

  /** The listed apps, and any hidden app this computer still holds a connection to. */
  async catalog(): Promise<ConnectorRow[]> {
    const records = await this.deps.accounts.all();
    const rows: ConnectorRow[] = [];
    for (const definition of CONNECTORS) {
      const record = records[definition.id] ?? null;
      if (!isConnectorListed(definition.id) && !holdsConnection(record)) continue;
      rows.push({ definition, account: await this.summary(definition, record) });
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
      if (!definition) continue;
      for (const slot of listSlots(record)) {
        const serverName = slot.managedServerName;
        const entry = serverName ? registry[serverName] : undefined;
        if (!serverName || !entry) continue;
        if ((await this.slotSummary(definition, slot)).state !== "connected") continue;
        const expected = await this.expectedCredential(definition, slot, serverName, entry);
        // An account that should carry a credential but has none usable is not offered.
        if (expected === null) continue;
        connected.push({
          connectorId: definition.id,
          name: definition.name,
          serverName,
          ...(expected ? { expected } : {}),
        });
        // One connected server per connector in the app command list.
        break;
      }
    }
    connected.sort((left, right) => left.name.localeCompare(right.name));
    return agentAppsFor({ agentId, connected, port });
  }

  /**
   * Whether this agent may use each connected app (per-agent availability switch).
   * Returns `enforceable: false` when the host cannot guarantee hiding/blocking connector tools
   * (unknown agent, Bot-isolated launch, remote-model or remote-inference agent).
   */
  async agentAvailability(agentId: string): Promise<ConnectorAgentAvailabilityResult> {
    if (!this.deps.home || !this.deps.agents) {
      return {
        agentId,
        enforceable: false,
        reason: "unknown_agent",
        disabledConnectorIds: [],
        fileState: "missing",
        diagnostic: codes.UNAVAILABLE,
      };
    }
    const agent = this.deps.agents.getAgent(agentId);
    if (!agent) {
      return {
        agentId,
        enforceable: false,
        reason: "unknown_agent",
        disabledConnectorIds: [],
        fileState: "missing",
      };
    }
    const port = connectorAgentLaunchPort(this.deps.agents);
    const withheld = await port.withholdsHostServers(agentId);
    const snapshot = getAgentConnectorAvailability(this.deps.home, agentId);
    return {
      agentId,
      enforceable: !withheld,
      ...(withheld ? { reason: "withheld" as const } : {}),
      disabledConnectorIds: snapshot.disabledConnectorIds,
      fileState: snapshot.fileState,
    };
  }

  /** Turns one connector on or off for one agent. Fails closed on unreadable files. */
  async setAgentAvailability(
    agentId: string,
    connectorId: string,
    enabled: boolean,
  ): Promise<ConnectorAgentAvailabilityResult> {
    if (!this.deps.home || !this.deps.agents) {
      throw new ConnectorsError(codes.UNAVAILABLE);
    }
    const current = await this.agentAvailability(agentId);
    if (!current.enforceable) {
      return { ...current, diagnostic: codes.UNAVAILABLE };
    }
    const result = setAgentConnectorAvailability(this.deps.home, agentId, connectorId, enabled);
    if (!result.ok) {
      const diagnostic =
        result.reason === "invalid"
          ? codes.INVALID_REQUEST
          : result.reason === "unreadable"
            ? codes.STORE_UNAVAILABLE
            : codes.STORE_UNAVAILABLE;
      return {
        agentId,
        enforceable: true,
        disabledConnectorIds: current.disabledConnectorIds,
        fileState: result.reason === "unreadable" ? "unreadable" : current.fileState,
        diagnostic,
      };
    }
    return {
      agentId,
      enforceable: true,
      disabledConnectorIds: result.snapshot.disabledConnectorIds,
      fileState: result.snapshot.fileState,
    };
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
  private async pickConnectedSlot(
    definition: ConnectorDefinition,
    root: ConnectorAccountRecord,
    accountId?: string,
  ): Promise<ConnectorAccountRecord | null> {
    const requestedId = accountId ? normalizeAccountId(accountId) : null;
    const candidates = requestedId
      ? [findSlot(root, requestedId)].filter(
          (slot): slot is ConnectorAccountRecord => slot !== null,
        )
      : listSlots(root);
    for (const slot of candidates) {
      if (
        slot.managedServerName &&
        (await this.slotSummary(definition, slot)).state === "connected"
      ) {
        return slot;
      }
    }
    return null;
  }

  async tools(
    connectorId: string,
    accountId?: string,
  ): Promise<{ tools: ConnectorToolSummary[]; partial: boolean }> {
    this.assertPlan();
    const definition = this.definition(connectorId);
    const root = await this.requireRecord(connectorId);
    const record = await this.pickConnectedSlot(definition, root, accountId);
    const name = record?.managedServerName;
    if (!record || !name) throw new ConnectorsError(codes.NOT_CONNECTED);
    const entry = this.deps.registry.read()[name];
    if (!entry || (entry.type !== "http" && entry.type !== "sse"))
      throw new ConnectorsError(codes.NOT_CONNECTED);
    if (!isConnectorAddress(definition, entry.url))
      throw new ConnectorsError(codes.SERVER_CONFLICT);
    // The reviewed reader speaks streamable HTTP only.
    if (entry.type !== "http") throw new ConnectorToolsError(codes.TOOLS_UNSUPPORTED);
    const headers: Record<string, string> = { ...entry.headers };
    this.assertPlan();
    if (record.authKind === "oauth2") {
      const header = await this.deps.oauth?.authorizationHeader(name, undefined, entry.url);
      if (!header) throw new ConnectorToolsError(codes.TOOLS_AUTHENTICATION);
      headers.Authorization = header;
    }
    this.assertPlan();
    if (this.toolListings >= 2) throw new ConnectorToolsError(codes.TOOLS_LIMIT);
    this.toolListings += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const result = await this.listTools({ url: entry.url, headers }, controller.signal);
      this.assertPlan();
      return summarizeConnectorTools({ ...result, secrets: Object.values(headers) });
    } finally {
      clearTimeout(timer);
      controller.abort();
      this.toolListings -= 1;
    }
  }

  private assertPlan(): void {
    if (this.deps.planAllows?.() === false) throw new ConnectorsError(codes.PLAN_REQUIRED);
  }

  async connect(input: ConnectorConnectInput): Promise<ConnectorActionResult> {
    const definition = this.definition(input.connectorId);
    this.assertPlan();
    // A hidden app takes no new connection; a saved one can still sign in or replace its key.
    if (
      !isConnectorListed(definition.id) &&
      !holdsConnection(await this.deps.accounts.get(definition.id))
    )
      throw new ConnectorsError(codes.UNAVAILABLE);
    this.assertExecutable(definition);
    if (input.key !== undefined)
      return this.connectWithKey(
        definition,
        input.key,
        input.accountId,
        input.accountLabel,
        input.addAccount,
      );
    if (!definition.authKinds.includes("oauth2")) throw new ConnectorsError(codes.KEY_REQUIRED);
    return this.connectWithOauth(definition, input);
  }

  async test(connectorId: string, accountId?: string): Promise<ConnectorActionResult> {
    this.assertPlan();
    const definition = this.definition(connectorId);
    const root = await this.requireRecord(connectorId);
    const targetId = normalizeAccountId(accountId);
    const record = findSlot(root, targetId);
    if (!record) throw new ConnectorsError(codes.NOT_CONNECTED);
    this.assertPlan();
    if (record.authKind === "oauth2") {
      const status = await this.oauthStatus(definition, record);
      const verified = status.state === "connected";
      const nextSlot: ConnectorAccountRecord = {
        ...record,
        state: status.state === "disconnected" ? "not-connected" : status.state,
        verified,
        lastTestedAt: this.now(),
      };
      const saved = saveSlot(root, targetId, nextSlot);
      await this.deps.accounts.set(saved);
      return {
        account: await this.summary(definition, saved),
        ok: verified,
        ...(verified ? {} : { diagnostic: this.oauthDiagnostic(status) }),
      };
    }
    if (!record.key) throw new ConnectorsError(codes.NOT_CONNECTED);
    const testUrl = definition.apiKey?.testUrl ?? null;
    if (!testUrl) {
      const saved = saveSlot(root, targetId, { ...record, lastTestedAt: this.now() });
      await this.deps.accounts.set(saved);
      return {
        account: await this.summary(definition, saved),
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
    const nextSlot: ConnectorAccountRecord = {
      ...record,
      ...(verified ? {} : { state: "failed" }),
      verified,
      lastTestedAt: this.now(),
    };
    const saved = saveSlot(root, targetId, nextSlot);
    await this.deps.accounts.set(saved);
    return {
      account: await this.summary(definition, saved),
      ok: verified,
      ...(diagnostic ? { diagnostic } : {}),
    };
  }

  /** Force an OAuth refresh now. Key-auth accounts have nothing to refresh. */
  async refresh(connectorId: string, accountId?: string): Promise<ConnectorActionResult> {
    this.assertPlan();
    const definition = this.definition(connectorId);
    const root = await this.requireRecord(connectorId);
    const targetId = normalizeAccountId(accountId);
    const record = findSlot(root, targetId);
    if (!record) throw new ConnectorsError(codes.NOT_CONNECTED);
    this.assertPlan();
    if (record.authKind !== "oauth2") {
      const saved = saveSlot(root, targetId, { ...record, lastTestedAt: this.now() });
      await this.deps.accounts.set(saved);
      return {
        account: await this.summary(definition, saved),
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
    const nextSlot: ConnectorAccountRecord = {
      ...record,
      state: status.state === "disconnected" ? "not-connected" : status.state,
      verified: header !== null && status.state === "connected",
      lastTestedAt: this.now(),
    };
    const saved = saveSlot(root, targetId, nextSlot);
    await this.deps.accounts.set(saved);
    return {
      account: await this.summary(definition, saved),
      ok: nextSlot.verified,
      ...(nextSlot.verified ? {} : { diagnostic: this.oauthDiagnostic(status) }),
    };
  }

  /** Ends the session and deletes every token/key this host holds for the target account. */
  async disconnect(connectorId: string, accountId?: string): Promise<ConnectorActionResult> {
    const definition = this.definition(connectorId);
    const root = await this.requireRecord(connectorId);
    const targetId = normalizeAccountId(accountId);
    const record = findSlot(root, targetId);
    if (!record) throw new ConnectorsError(codes.NOT_CONNECTED);
    if (record.authKind === "oauth2" && record.managedServerName && this.deps.oauth) {
      await this.deps.oauth.disconnect(record.managedServerName);
    }
    this.removeManagedServer(record, definition);
    const nextSlot: ConnectorAccountRecord = {
      connectorId,
      ...(record.label ? { label: record.label } : {}),
      authKind: record.authKind,
      state: "not-connected",
      connectedAt: record.connectedAt,
      verified: false,
    };
    const saved = saveSlot(root, targetId, nextSlot);
    await this.deps.accounts.set(saved);
    return { account: await this.summary(definition, saved), ok: true };
  }

  /** Disconnect and forget the target account (or all records when no extra accounts remain). */
  async delete(connectorId: string, accountId?: string): Promise<ConnectorActionResult> {
    const definition = this.definition(connectorId);
    const root = await this.deps.accounts.get(connectorId);
    if (root) {
      if (accountId !== undefined) {
        const targetId = normalizeAccountId(accountId);
        const slot = findSlot(root, targetId);
        if (!slot) throw new ConnectorsError(codes.NOT_CONNECTED);
        if (slot.authKind === "oauth2" && slot.managedServerName && this.deps.oauth) {
          await this.deps.oauth.disconnect(slot.managedServerName).catch(() => undefined);
        }
        this.removeManagedServer(slot, definition);
        const next = deleteSlot(root, targetId);
        if (next) {
          await this.deps.accounts.set(next);
          return { account: await this.summary(definition, next), ok: true };
        }
        await this.deps.accounts.delete(connectorId);
      } else {
        for (const slot of listSlots(root)) {
          if (slot.authKind === "oauth2" && slot.managedServerName && this.deps.oauth) {
            await this.deps.oauth.disconnect(slot.managedServerName).catch(() => undefined);
          }
          this.removeManagedServer(slot, definition);
        }
        await this.deps.accounts.delete(connectorId);
      }
    }
    return {
      account: {
        connectorId,
        state: "not-connected",
        verified: false,
        keySaved: false,
        managedServer: false,
        accounts: [],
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
  ): Promise<ConnectorActionResult> {
    const oauth = this.deps.oauth;
    if (!oauth) throw new ConnectorsError(codes.OAUTH_UNAVAILABLE);
    if (definition.endpoint.kind !== "mcp") throw new ConnectorsError(codes.UNAVAILABLE);
    const root = await this.deps.accounts.get(definition.id);
    const targetId = input.addAccount ? newAccountId() : normalizeAccountId(input.accountId);
    const name = managedServerName(definition.id, targetId);
    const serverUrl = definition.endpoint.url;
    // A typed client wins; `reuseClient` asks for the one the OAuth service kept.
    const reuse = !input.clientId && input.reuseClient === true;
    const startDevice = input.deviceSignIn ? this.deviceStart(definition, name, serverUrl) : null;
    if (!startDevice) await this.assertOauthClient(definition, input, name, serverUrl);
    const previous = input.addAccount ? null : findSlot(root, targetId);
    const clientId = input.clientId ?? (reuse ? previous?.clientId : undefined);
    const label = normalizeLabel(input.accountLabel) ?? previous?.label;
    const status = await this.startManagedOauth(
      definition,
      name,
      serverUrl,
      input,
      reuse,
      previous,
      startDevice,
    );
    const slot: ConnectorAccountRecord = {
      connectorId: definition.id,
      ...(label ? { label } : {}),
      authKind: "oauth2",
      state: status.state === "disconnected" ? "pending" : status.state,
      connectedAt: this.now(),
      verified: status.state === "connected",
      managedServerName: name,
      ...(clientId ? { clientId } : {}),
      ...(input.callbackPort !== undefined ? { callbackPort: input.callbackPort } : {}),
    };
    const saved = saveSlot(root, targetId, slot);
    await this.deps.accounts.set(saved);
    return {
      account: await this.summary(definition, saved),
      ok: status.state !== "failed",
      ...(status.state === "failed" ? { diagnostic: this.oauthDiagnostic(status) } : {}),
    };
  }

  private async assertOauthClient(
    definition: ConnectorDefinition,
    input: ConnectorConnectInput,
    name: string,
    serverUrl: string,
  ): Promise<void> {
    if (!definition.requiresOwnOAuthClient || input.clientId) return;
    const kept =
      input.reuseClient === true && (await this.deps.oauth?.hasClient?.(name, serverUrl));
    if (!kept) throw new ConnectorsError(codes.OAUTH_CLIENT_REQUIRED);
  }

  /** A short-code sign-in for this app, or a refusal when the host has no registration for it. */
  private deviceStart(
    definition: ConnectorDefinition,
    name: string,
    serverUrl: string,
  ): () => Promise<McpOauthStatus> {
    const oauth = this.deps.oauth;
    const device = this.deviceSignIn(definition.id);
    if (!device || !oauth?.startDevice) throw new ConnectorsError(codes.OAUTH_UNAVAILABLE);
    const start = oauth.startDevice.bind(oauth);
    return () => start({ name, serverUrl, client: device.client });
  }

  private async startManagedOauth(
    definition: ConnectorDefinition,
    name: string,
    serverUrl: string,
    input: ConnectorConnectInput,
    reuse: boolean,
    previous: ConnectorAccountRecord | null | undefined,
    startDevice: (() => Promise<McpOauthStatus>) | null,
  ): Promise<McpOauthStatus> {
    const oauth = this.deps.oauth;
    if (!oauth) throw new ConnectorsError(codes.OAUTH_UNAVAILABLE);
    // A saved key header would win over the sign-in token at launch, so it goes with the key.
    const replacedKey =
      previous?.authKind === "api-key" || previous?.authKind === "bearer-token" ? previous : null;
    this.ensureManagedServer(
      definition,
      name,
      undefined,
      undefined,
      replacedKey ? keyHeaderName(definition) : undefined,
    );
    try {
      return await (startDevice
        ? startDevice()
        : oauth.start(oauthStartInput(name, serverUrl, definition.scopes, input, reuse)));
    } catch (error) {
      if (!previous?.managedServerName) this.deps.registry.write({ removeServers: [name] });
      else if (replacedKey?.key)
        this.ensureManagedServer(definition, name, replacedKey.key, replacedKey.authKind);
      throw error;
    }
  }

  private async connectWithKey(
    definition: ConnectorDefinition,
    key: string,
    accountId?: string,
    accountLabel?: string,
    addAccount?: boolean,
  ): Promise<ConnectorActionResult> {
    const trimmed = key.trim();
    if (!trimmed) throw new ConnectorsError(codes.KEY_REQUIRED);
    if (!definition.apiKey?.header) throw new ConnectorsError(codes.AUTH_UNSUPPORTED);
    const keyKind: ConnectorAuthKind =
      definition.apiKey.header === "x-api-key" ? "api-key" : "bearer-token";
    if (!definition.authKinds.includes("api-key") && !definition.authKinds.includes("bearer-token"))
      throw new ConnectorsError(codes.AUTH_UNSUPPORTED);
    if (definition.endpoint.kind !== "mcp") throw new ConnectorsError(codes.UNAVAILABLE);
    const root = await this.deps.accounts.get(definition.id);
    const targetId = addAccount ? newAccountId() : normalizeAccountId(accountId);
    const name = managedServerName(definition.id, targetId);
    const previous = addAccount ? null : findSlot(root, targetId);
    if (previous?.authKind === "oauth2" && this.deps.oauth) {
      await this.deps.oauth.disconnect(name).catch(() => undefined);
    }
    const label = normalizeLabel(accountLabel) ?? previous?.label;
    const slot: ConnectorAccountRecord = {
      connectorId: definition.id,
      ...(label ? { label } : {}),
      authKind: keyKind,
      state: "connected",
      connectedAt: previous?.connectedAt ?? this.now(),
      verified: false,
      managedServerName: name,
      key: trimmed,
    };
    this.ensureManagedServer(definition, name, slot.key, slot.authKind);
    const saved = saveSlot(root, targetId, slot);
    await this.deps.accounts.set(saved);
    return { account: await this.summary(definition, saved), ok: true };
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
    dropHeader?: string,
  ): void {
    if (definition.endpoint.kind !== "mcp") throw new ConnectorsError(codes.UNAVAILABLE);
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
      if (resolvedHeaders && dropHeader) {
        const kept = Object.entries(resolvedHeaders).filter(
          ([header]) => header.toLowerCase() !== dropHeader.toLowerCase(),
        );
        resolvedHeaders = kept.length > 0 ? Object.fromEntries(kept) : undefined;
      }
    }
    const result = this.deps.registry.write({
      servers: {
        [name]: {
          type: definition.endpoint.transport,
          url: definition.endpoint.url,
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

  private async slotSummary(
    definition: ConnectorDefinition,
    record: ConnectorAccountRecord,
  ): Promise<ConnectorAccountItem> {
    const accountId = record.accountId ?? DEFAULT_ACCOUNT_ID;
    let state = record.state;
    let verified = record.verified;
    let clientReusable: boolean | undefined;
    if (record.authKind === "oauth2" && record.managedServerName && this.deps.oauth) {
      clientReusable = await this.deps.oauth
        .hasClient?.(
          record.managedServerName,
          definition.endpoint.kind === "mcp" ? definition.endpoint.url : undefined,
        )
        .catch(() => false);
      const status = await this.deps.oauth
        .status(record.managedServerName)
        .catch(() => ({ state: "failed" as const }));
      state = status.state === "disconnected" ? "not-connected" : status.state;
      verified = status.state === "connected";
    }
    return {
      accountId,
      isDefault: accountId === DEFAULT_ACCOUNT_ID,
      ...(record.label ? { label: record.label } : {}),
      state,
      ...(record.authKind ? { authKind: record.authKind } : {}),
      ...(record.connectedAt ? { connectedAt: record.connectedAt } : {}),
      ...(record.lastTestedAt ? { lastTestedAt: record.lastTestedAt } : {}),
      verified,
      keySaved: Boolean(record.key),
      managedServer: Boolean(record.managedServerName),
      ...(record.managedServerName ? { serverName: record.managedServerName } : {}),
      ...(record.clientId ? { clientId: record.clientId } : {}),
      ...(clientReusable !== undefined ? { clientReusable } : {}),
      ...(record.callbackPort !== undefined ? { callbackPort: record.callbackPort } : {}),
      ...this.deviceSummary(definition, record),
    };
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
        accounts: [],
        ...this.deviceSummary(definition, null),
      };
    }
    const items: ConnectorAccountItem[] = [];
    for (const slot of listSlots(record)) {
      items.push(await this.slotSummary(definition, slot));
    }
    const primary =
      items.find((item) => item.state === "connected") ??
      items.find((item) => item.state === "pending" || item.state === "needs-sign-in") ??
      items[0];
    if (!primary) {
      return {
        connectorId: definition.id,
        state: "not-connected",
        verified: false,
        keySaved: false,
        managedServer: false,
        accounts: [],
        ...this.deviceSummary(definition, null),
      };
    }
    return {
      connectorId: definition.id,
      state: primary.state,
      ...(primary.authKind ? { authKind: primary.authKind } : {}),
      ...(primary.connectedAt ? { connectedAt: primary.connectedAt } : {}),
      ...(primary.lastTestedAt ? { lastTestedAt: primary.lastTestedAt } : {}),
      verified: primary.verified,
      keySaved: items.some((item) => item.keySaved),
      managedServer: items.some((item) => item.managedServer),
      accounts: items,
      ...(primary.clientId ? { clientId: primary.clientId } : {}),
      ...(primary.clientReusable !== undefined ? { clientReusable: primary.clientReusable } : {}),
      ...(primary.callbackPort !== undefined ? { callbackPort: primary.callbackPort } : {}),
      ...(primary.deviceSignIn ? { deviceSignIn: primary.deviceSignIn } : {}),
    };
  }

  /** Nothing at all for an app without a configured registration, so the option stays hidden. */
  private deviceSummary(
    definition: ConnectorDefinition,
    record: ConnectorAccountRecord | null,
  ): Partial<ConnectorAccountSummary> {
    const device = this.deps.oauth?.startDevice ? this.deviceSignIn(definition.id) : null;
    if (!device) return {};
    const prompt = record?.managedServerName
      ? this.deps.oauth?.devicePrompt?.(record.managedServerName)
      : null;
    return {
      deviceSignIn: {
        ...(device.installUrl ? { installUrl: device.installUrl } : {}),
        ...(prompt ? { prompt } : {}),
      },
    };
  }
}
