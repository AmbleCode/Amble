import type {
  ConnectorAccountSummary,
  ConnectorDefinition,
  ConnectorRiskKind,
  ConnectorRow,
} from "@getpaseo/protocol/connectors";
import { connectorsResources } from "@/i18n/resources/connectors";

export type ConnectorStatusTone = "success" | "warning" | "error" | "muted";

export interface ConnectorStatus {
  key: string;
  tone: ConnectorStatusTone;
}

const DEFAULTS = connectorsResources.en;
const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]);

/** Copy lives in the feature resource; the English string is the fallback for older catalogs. */
export function connectorText(
  translate: (key: string, values?: Record<string, unknown>) => string,
  key: string,
  values?: Record<string, unknown>,
): string {
  return translate(`connectors.${key}`, {
    defaultValue: DEFAULTS[key as keyof typeof DEFAULTS],
    ...values,
  });
}

/** True when the English fallback for a key exists; used by tests and diagnostics. */
export function hasConnectorCopy(key: string): boolean {
  return key in DEFAULTS;
}

export function connectorStatus(account: ConnectorAccountSummary): ConnectorStatus {
  switch (account.state) {
    case "connected":
      return account.verified
        ? { key: "state_connected", tone: "success" }
        : { key: "state_unverified", tone: "warning" };
    case "pending":
      return { key: "state_pending", tone: "warning" };
    case "needs-sign-in":
      return { key: "state_needs-sign-in", tone: "warning" };
    case "failed":
      return { key: "state_failed", tone: "error" };
    case "not-connected":
      return { key: "state_not-connected", tone: "muted" };
  }
}

function normalize(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase();
}

/** Every token must appear in the app's public text fields. */
export function filterConnectorRows(rows: readonly ConnectorRow[], query: string): ConnectorRow[] {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...rows];
  return rows.filter((row) => {
    const text = normalize(
      [
        row.definition.name,
        row.definition.category,
        row.definition.description,
        ...row.definition.kindHints,
        row.definition.availability,
      ].join(" "),
    );
    return tokens.every((token) => text.includes(token));
  });
}

/** The vendor host only. The full endpoint is never shown as a copyable address. */
export function connectorHost(definition: ConnectorDefinition): string {
  const raw =
    definition.endpoint.kind === "mcp" ? definition.endpoint.url : definition.endpoint.baseUrl;
  try {
    return new URL(raw).hostname;
  } catch {
    return "";
  }
}

export function connectorKeyHintHost(definition: ConnectorDefinition): string {
  if (!definition.apiKey) return "";
  try {
    return new URL(definition.apiKey.hintUrl).hostname;
  } catch {
    return "";
  }
}

/** Where one app is in its life on this computer. Each stage has exactly one main action. */
export type ConnectorStage = "setup" | "waiting" | "reconnect" | "connected";

export function connectorStage(account: ConnectorAccountSummary): ConnectorStage {
  switch (account.state) {
    case "not-connected":
      return "setup";
    case "pending":
      return "waiting";
    case "needs-sign-in":
    case "failed":
      return "reconnect";
    case "connected":
      return "connected";
  }
}

export type ConnectorAuthMode = "oauth2" | "device" | "key";

/**
 * The ways this app can be connected. A key is offered only when the catalogue documents where
 * it goes: the host refuses a key for an entry without it.
 */
export function connectorAuthModes(
  definition: ConnectorDefinition,
  /** A host that can sign in with a short code says so here; that replaces the browser sign-in. */
  account?: ConnectorAccountSummary,
): ConnectorAuthMode[] {
  const modes: ConnectorAuthMode[] = [];
  if (definition.authKinds.includes("oauth2"))
    modes.push(account?.deviceSignIn ? "device" : "oauth2");
  const keyKind =
    definition.authKinds.includes("api-key") || definition.authKinds.includes("bearer-token");
  if (keyKind && definition.apiKey) modes.push("key");
  return modes;
}

/**
 * True when connecting takes a sign-in and nothing else: the vendor registers Amble's client
 * itself, so there is no client ID, secret or key to type.
 */
export function connectorSignInIsOneClick(definition: ConnectorDefinition): boolean {
  return (
    definition.availability === "general" &&
    !definition.requiresOwnOAuthClient &&
    connectorAuthModes(definition).includes("oauth2")
  );
}

/**
 * True when the only thing between the person and a sign-in form is registering their own OAuth
 * client. That setup is for advanced use, so the sheet keeps it folded until asked for.
 */
export function connectorSetupIsAdvanced(
  definition: ConnectorDefinition,
  stage: ConnectorStage,
  mode: ConnectorAuthMode,
  reusingKeptClient: boolean,
): boolean {
  return (
    stage === "setup" &&
    mode === "oauth2" &&
    definition.requiresOwnOAuthClient &&
    !reusingKeptClient
  );
}

/**
 * The way of connecting a sheet opens on. A saved connection keeps the way it was made; anything
 * not connected opens on sign-in when that is one click. The other ways stay behind a button.
 */
export function connectorInitialMode(row: ConnectorRow): ConnectorAuthMode {
  const { account, definition } = row;
  const modes = connectorAuthModes(definition, account);
  const signIn: ConnectorAuthMode = account.deviceSignIn ? "device" : "oauth2";
  if (
    account.state === "not-connected" &&
    connectorSignInIsOneClick(definition) &&
    modes.includes(signIn)
  ) {
    return signIn;
  }
  if (account.authKind) {
    const own: ConnectorAuthMode = account.authKind === "oauth2" ? signIn : "key";
    if (modes.includes(own)) return own;
  }
  return modes[0] ?? "oauth2";
}

export type ConnectorPrimaryKind =
  | "connect-oauth"
  | "connect-key"
  | "sign-in-again"
  | "replace-key"
  | "check"
  | "test"
  | "none";

export interface ConnectorPrimary {
  kind: ConnectorPrimaryKind;
  /** The English copy key; `connectOAuth` takes `{ name }`. */
  labelKey: string;
}

/**
 * The one main action for the current state: Connect, then Check sign-in while waiting, Sign in
 * again or Replace key when the account stopped working, and Test only when a connected app has
 * never been verified. A verified, connected app has no main action; its menu has the rest.
 */
export function connectorPrimaryAction(
  account: ConnectorAccountSummary,
  mode: ConnectorAuthMode,
  /** The person chose to sign in again or replace the key, so the setup form is open. */
  reconnecting = false,
): ConnectorPrimary {
  const stage = connectorStage(account);
  if (stage === "setup") {
    return mode !== "key"
      ? { kind: "connect-oauth", labelKey: "connectOAuth" }
      : { kind: "connect-key", labelKey: "connect" };
  }
  if (stage === "reconnect" || reconnecting) {
    return mode !== "key"
      ? { kind: "sign-in-again", labelKey: "signInAgain" }
      : { kind: "replace-key", labelKey: "replaceKey" };
  }
  if (stage === "waiting") return { kind: "check", labelKey: "checkSignIn" };
  return account.verified
    ? { kind: "none", labelKey: "" }
    : { kind: "test", labelKey: "testConnection" };
}

export type ConnectorMenuAction =
  | "test"
  | "refresh"
  | "reconnect"
  | "start-over"
  | "cancel-sign-in"
  | "disconnect"
  | "remove";

/**
 * Secondary actions, in menu order. Anything that can delete a credential is last. An app
 * with nothing saved has no menu at all.
 */
export function connectorMenuActions(account: ConnectorAccountSummary): ConnectorMenuAction[] {
  const stage = connectorStage(account);
  if (stage === "setup") return account.keySaved || account.managedServer ? ["remove"] : [];
  if (stage === "waiting") return ["start-over", "cancel-sign-in", "remove"];
  const actions: ConnectorMenuAction[] = [];
  // An untested connection has Test as its main action, so the menu does not repeat it.
  if (stage === "reconnect" || account.verified) actions.push("test");
  if (stage === "connected") {
    if (account.authKind === "oauth2") actions.push("refresh");
    actions.push("reconnect");
  }
  actions.push("disconnect", "remove");
  return actions;
}

export interface ConnectorStep {
  id: "vendor" | "client" | "credentials" | "sign-in" | "device" | "key-create" | "key-paste";
}

/**
 * The ordered setup steps for one way of connecting, from the catalogue only. A step the app
 * does not need is absent, so a plain sign-in has a single step.
 */
export function connectorSetupSteps(
  definition: ConnectorDefinition,
  mode: ConnectorAuthMode,
): ConnectorStep[] {
  if (mode === "key") return [{ id: "key-create" }, { id: "key-paste" }];
  if (mode === "device") return [{ id: "device" }];
  const steps: ConnectorStep[] = [];
  if (definition.availability !== "general") steps.push({ id: "vendor" });
  if (definition.requiresOwnOAuthClient) {
    steps.push({ id: "client" }, { id: "credentials" });
  }
  steps.push({ id: "sign-in" });
  return steps;
}

/** The address the sign-in comes back to. The port is chosen when sign-in starts. */
export const CONNECTOR_REDIRECT_ADDRESS = "http://127.0.0.1/callback";

/** The return address for a fixed port, or the portless one when the host picks the port. */
export function connectorRedirectAddress(port?: number | null): string {
  return port ? `http://127.0.0.1:${port}/callback` : CONNECTOR_REDIRECT_ADDRESS;
}

/** The host refuses ports below this; they need elevated rights on some systems. */
export const MIN_CALLBACK_PORT = 1024;
export const MAX_CALLBACK_PORT = 65_535;

export type CallbackPortInput =
  | { kind: "none" }
  | { kind: "port"; port: number }
  | { kind: "invalid" };

/** What the person typed in the optional port field. Empty means the host picks a free port. */
export function parseCallbackPort(text: string): CallbackPortInput {
  const trimmed = text.trim();
  if (!trimmed) return { kind: "none" };
  if (!/^\d{1,5}$/.test(trimmed)) return { kind: "invalid" };
  const port = Number(trimmed);
  return port >= MIN_CALLBACK_PORT && port <= MAX_CALLBACK_PORT
    ? { kind: "port", port }
    : { kind: "invalid" };
}

/**
 * Whether sign-in can start from the client the host kept, so nothing needs retyping. Only a
 * host that advertises sign-in options reports this, and only an app that needs its own client
 * uses it.
 */
export function connectorClientKept(
  definition: ConnectorDefinition,
  account: ConnectorAccountSummary,
  oauthOptions: boolean,
): boolean {
  return (
    oauthOptions &&
    definition.requiresOwnOAuthClient &&
    account.clientReusable === true &&
    Boolean(account.clientId)
  );
}

export interface ConnectorConnectFields {
  mode: ConnectorAuthMode;
  key: string;
  clientId: string;
  clientSecret: string;
  port: CallbackPortInput;
  /** Sign in with the client the host kept instead of typed fields. */
  reusingKeptClient: boolean;
  /** The host advertises `connectorOauthOptions`; without it the new fields are never sent. */
  oauthOptions: boolean;
}

export interface ConnectorConnectRequest {
  action: "connect";
  key?: string;
  clientId?: string;
  clientSecret?: string;
  callbackPort?: number;
  reuseClient?: boolean;
  deviceSignIn?: boolean;
}

/**
 * The connect request for what the person entered, or null when it is not ready. A host that
 * does not advertise sign-in options never receives a port or a reuse flag, so it cannot
 * silently ignore them.
 */
export function connectorConnectRequest(
  definition: ConnectorDefinition,
  entered: ConnectorConnectFields,
): ConnectorConnectRequest | null {
  if (entered.mode === "key") {
    const key = entered.key.trim();
    return key ? { action: "connect", key } : null;
  }
  if (entered.mode === "device") return { action: "connect", deviceSignIn: true };
  const options = entered.oauthOptions && definition.requiresOwnOAuthClient;
  if (options && entered.port.kind === "invalid") return null;
  const port = options && entered.port.kind === "port" ? { callbackPort: entered.port.port } : {};
  if (options && entered.reusingKeptClient)
    return { action: "connect", reuseClient: true, ...port };
  const clientId = entered.clientId.trim();
  const clientSecret = entered.clientSecret.trim();
  if (definition.requiresOwnOAuthClient && !clientId) return null;
  return {
    action: "connect",
    ...(clientId ? { clientId } : {}),
    ...(clientSecret ? { clientSecret } : {}),
    ...port,
  };
}

/** Google serves its Workspace servers from one domain and issues its clients in one console. */
export function isGoogleConnector(definition: ConnectorDefinition): boolean {
  return connectorHost(definition).endsWith(".googleapis.com");
}

/**
 * COMPAT(connectorCatalogHints): the console links an older host does not publish. A newer
 * host's catalogue `consoleUrl` wins. Remove after 2027-12-05.
 */
const FALLBACK_CONSOLE_BY_ID: Record<string, string> = {
  github: "https://github.com/settings/developers",
  slack: "https://api.slack.com/apps",
};
const FALLBACK_GOOGLE_CONSOLE = "https://console.cloud.google.com/apis/credentials";

function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Where the vendor issues an OAuth client: the catalogue's link when the host publishes one,
 * else the app's own, else the vendor guide.
 */
export function connectorClientConsoleUrl(definition: ConnectorDefinition): string {
  // The wire schema already requires https; checking again keeps a link from ever opening
  // anything else.
  if (definition.consoleUrl && isHttps(definition.consoleUrl)) return definition.consoleUrl;
  if (isGoogleConnector(definition)) return FALLBACK_GOOGLE_CONSOLE;
  return FALLBACK_CONSOLE_BY_ID[definition.id] ?? definition.docsUrl;
}

export function connectorLinkHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

const RISK_ORDER: ConnectorRiskKind[] = [
  "read",
  "write",
  "send",
  "share",
  "delete",
  "pay",
  "credential_change",
  "other",
];

/** The kinds of action agents can take through this app, safest first, each once. */
export function connectorPermissionKinds(definition: ConnectorDefinition): ConnectorRiskKind[] {
  return RISK_ORDER.filter((kind) => definition.kindHints.includes(kind));
}

export function permissionTextKey(kind: ConnectorRiskKind): string {
  return kind === "other" ? "perm_miscellaneous" : `perm_${kind}`;
}

const SCOPE_KEYS: Record<string, string> = {
  "gmail.readonly": "scope_gmail_readonly",
  "gmail.compose": "scope_gmail_compose",
  "gmail.modify": "scope_gmail_modify",
  "drive.readonly": "scope_drive_readonly",
  "drive.file": "scope_drive_file",
  "calendar.calendarlist.readonly": "scope_calendar_calendarlist_readonly",
  "calendar.events.freebusy": "scope_calendar_events_freebusy",
  "calendar.events.readonly": "scope_calendar_events_readonly",
  "calendar.events": "scope_calendar_events",
};

export interface ConnectorScopeLabel {
  /** Copy key for a scope Amble can describe; absent for any other. */
  key?: string;
  /** The vendor's own scope name, shown when no sentence is known. */
  raw: string;
}

/** A scope as a sentence when it is known; its own short name otherwise, never a guess. */
export function connectorScopeLabel(scope: string): ConnectorScopeLabel {
  const short = scope.includes("/auth/") ? scope.slice(scope.indexOf("/auth/") + 6) : scope;
  const key = SCOPE_KEYS[short];
  return key ? { key, raw: short } : { raw: short };
}

/**
 * A diagnostic is always shown with its stable code. Known codes also get a sentence; an
 * unknown code keeps its code alone rather than inventing a cause.
 */
export function connectorErrorText(
  translate: (key: string, values?: Record<string, unknown>) => string,
  code: string | undefined,
): string {
  if (!code) return "";
  const specific = `errors_${code}`;
  if (hasConnectorCopy(specific)) return connectorText(translate, specific);
  return connectorText(translate, "errorWithCode", { code });
}

export type ConnectorsLoadState =
  | { status: "loading" }
  | { status: "error"; code: string }
  | {
      status: "ready";
      rows: ConnectorRow[];
      diagnostic?: string;
    };

export function replaceConnectorRow(
  rows: readonly ConnectorRow[],
  account: ConnectorAccountSummary,
): ConnectorRow[] {
  return rows.map((row) => (row.definition.id === account.connectorId ? { ...row, account } : row));
}

/** Fields used by tests to ensure every placeholder a translation uses is supplied. */
export function translationFields(text: string): string[] {
  return fields(text);
}
