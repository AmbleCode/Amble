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

export type ConnectorAuthMode = "oauth2" | "key";

/**
 * The ways this app can be connected. A key is offered only when the catalogue documents where
 * it goes: the host refuses a key for an entry without it.
 */
export function connectorAuthModes(definition: ConnectorDefinition): ConnectorAuthMode[] {
  const modes: ConnectorAuthMode[] = [];
  if (definition.authKinds.includes("oauth2")) modes.push("oauth2");
  const keyKind =
    definition.authKinds.includes("api-key") || definition.authKinds.includes("bearer-token");
  if (keyKind && definition.apiKey) modes.push("key");
  return modes;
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
    return mode === "oauth2"
      ? { kind: "connect-oauth", labelKey: "connectOAuth" }
      : { kind: "connect-key", labelKey: "connect" };
  }
  if (stage === "reconnect" || reconnecting) {
    return mode === "oauth2"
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
  id: "vendor" | "client" | "credentials" | "sign-in" | "key-create" | "key-paste";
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

/** Google serves its Workspace servers from one domain and issues its clients in one console. */
export function isGoogleConnector(definition: ConnectorDefinition): boolean {
  return connectorHost(definition).endsWith(".googleapis.com");
}

const CONSOLE_BY_ID: Record<string, string> = {
  github: "https://github.com/settings/developers",
  slack: "https://api.slack.com/apps",
};
const GOOGLE_CONSOLE = "https://console.cloud.google.com/apis/credentials";

/** Where the vendor issues an OAuth client; the vendor guide when Amble is not sure. */
export function connectorClientConsoleUrl(definition: ConnectorDefinition): string {
  if (isGoogleConnector(definition)) return GOOGLE_CONSOLE;
  return CONSOLE_BY_ID[definition.id] ?? definition.docsUrl;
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
  return `perm_${kind}`;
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
