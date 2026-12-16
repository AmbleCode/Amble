import { describe, expect, it } from "vitest";
import type { ConnectorAccountSummary, ConnectorRow } from "@getpaseo/protocol/connectors";
import { ConnectorRiskKindSchema } from "@getpaseo/protocol/connectors";
import {
  connectorAuthModes,
  connectorClientConsoleUrl,
  connectorClientKept,
  connectorConnectRequest,
  connectorRedirectAddress,
  parseCallbackPort,
  type ConnectorConnectFields,
  connectorErrorText,
  connectorHost,
  connectorKeyHintHost,
  connectorMenuActions,
  connectorPermissionKinds,
  connectorPrimaryAction,
  connectorScopeLabel,
  connectorSetupSteps,
  connectorStatus,
  filterConnectorRows,
  hasConnectorCopy,
  isGoogleConnector,
  permissionTextKey,
  replaceConnectorRow,
} from "./model";
import type { ConnectorDefinition } from "@getpaseo/protocol/connectors";

const definition = (overrides: Partial<ConnectorDefinition> = {}): ConnectorDefinition => ({
  id: "github",
  name: "GitHub",
  category: "Code",
  description: "Repositories, issues, pull requests and code search.",
  docsUrl: "https://docs.github.com/mcp",
  source: "vendor docs read 2026-11-25",
  monogram: "GH",
  availability: "general",
  authKinds: ["oauth2", "api-key"],
  requiresOwnOAuthClient: false,
  scopes: [],
  endpoint: { kind: "mcp", transport: "http", url: "https://api.githubcopilot.com/mcp/" },
  apiKey: {
    header: "authorization-bearer",
    hintUrl: "https://github.com/settings/tokens",
    testUrl: "https://api.github.com/user",
  },
  kindHints: ["read", "write", "delete"],
  ...overrides,
});

const account = (overrides: Partial<ConnectorAccountSummary> = {}): ConnectorAccountSummary => ({
  connectorId: "github",
  state: "not-connected",
  verified: false,
  keySaved: false,
  managedServer: false,
  ...overrides,
});

const row = (overrides: Partial<ConnectorDefinition> = {}): ConnectorRow => ({
  definition: definition(overrides),
  account: account(),
});

describe("connector catalogue search and state", () => {
  it("filters on name, category, description and risk hints, all tokens required", () => {
    const rows = [
      row(),
      row({
        id: "notion",
        name: "Notion",
        category: "Work",
        description: "Workspace pages, databases, comments and search.",
      }),
    ];
    expect(filterConnectorRows(rows, "").map((entry) => entry.definition.id)).toEqual([
      "github",
      "notion",
    ]);
    expect(filterConnectorRows(rows, "work").map((entry) => entry.definition.id)).toEqual([
      "notion",
    ]);
    expect(filterConnectorRows(rows, "pull requests").map((entry) => entry.definition.id)).toEqual([
      "github",
    ]);
    expect(filterConnectorRows(rows, "github work")).toEqual([]);
  });

  it("distinguishes connected from verified and keeps each state truthful", () => {
    expect(connectorStatus(account({ state: "connected", verified: true }))).toEqual({
      key: "state_connected",
      tone: "success",
    });
    expect(connectorStatus(account({ state: "connected", verified: false }))).toEqual({
      key: "state_unverified",
      tone: "warning",
    });
    expect(connectorStatus(account({ state: "pending" }))).toEqual({
      key: "state_pending",
      tone: "warning",
    });
    expect(connectorStatus(account({ state: "needs-sign-in" }))).toEqual({
      key: "state_needs-sign-in",
      tone: "warning",
    });
    expect(connectorStatus(account({ state: "failed" }))).toEqual({
      key: "state_failed",
      tone: "error",
    });
    expect(connectorStatus(account())).toEqual({
      key: "state_not-connected",
      tone: "muted",
    });
  });

  it("builds setup steps from the catalogue only", () => {
    const ids = (d: ConnectorDefinition, mode: "oauth2" | "key") =>
      connectorSetupSteps(d, mode).map((step) => step.id);
    // A plain sign-in is a single step; a key is create then paste.
    expect(ids(definition(), "oauth2")).toEqual(["sign-in"]);
    expect(ids(definition(), "key")).toEqual(["key-create", "key-paste"]);
    const gmail = definition({
      id: "gmail",
      name: "Gmail",
      availability: "preview",
      requiresOwnOAuthClient: true,
      authKinds: ["oauth2"],
      apiKey: null,
    });
    expect(ids(gmail, "oauth2")).toEqual(["vendor", "client", "credentials", "sign-in"]);
    const slack = { ...gmail, id: "slack", availability: "requires-app-registration" as const };
    expect(ids(slack, "oauth2")).toEqual(["vendor", "client", "credentials", "sign-in"]);
  });

  it("offers a key only where the catalogue documents one", () => {
    expect(connectorAuthModes(definition())).toEqual(["oauth2", "key"]);
    expect(connectorAuthModes(definition({ authKinds: ["oauth2"] }))).toEqual(["oauth2"]);
    expect(connectorAuthModes(definition({ authKinds: ["api-key"] }))).toEqual(["key"]);
    // An api-key kind with no documented key page cannot be connected with a key.
    expect(connectorAuthModes(definition({ authKinds: ["api-key"], apiKey: null }))).toEqual([]);
  });

  it("gives each state exactly one main action", () => {
    const kind = (overrides: Partial<ConnectorAccountSummary>, mode: "oauth2" | "key" = "oauth2") =>
      connectorPrimaryAction(account(overrides), mode).kind;
    expect(kind({})).toBe("connect-oauth");
    expect(kind({}, "key")).toBe("connect-key");
    expect(kind({ state: "pending", authKind: "oauth2" })).toBe("check");
    expect(kind({ state: "needs-sign-in", authKind: "oauth2" })).toBe("sign-in-again");
    expect(kind({ state: "failed", authKind: "api-key" }, "key")).toBe("replace-key");
    expect(kind({ state: "connected", verified: false, keySaved: true })).toBe("test");
    expect(kind({ state: "connected", verified: true })).toBe("none");
    // Opening the form from the menu turns a connected app's main action into the reconnect.
    expect(
      connectorPrimaryAction(account({ state: "connected", verified: true }), "key", true).kind,
    ).toBe("replace-key");
  });

  it("keeps secondary actions in a menu, destructive ones last", () => {
    const actions = (overrides: Partial<ConnectorAccountSummary>) =>
      connectorMenuActions(account(overrides));
    expect(actions({})).toEqual([]);
    expect(actions({ keySaved: true })).toEqual(["remove"]);
    expect(actions({ state: "pending", authKind: "oauth2", managedServer: true })).toEqual([
      "start-over",
      "cancel-sign-in",
      "remove",
    ]);
    expect(actions({ state: "connected", verified: true, authKind: "oauth2" })).toEqual([
      "test",
      "refresh",
      "reconnect",
      "disconnect",
      "remove",
    ]);
    // An untested connection already has Test as its main action; key apps have no refresh.
    expect(
      actions({ state: "connected", verified: false, authKind: "api-key", keySaved: true }),
    ).toEqual(["reconnect", "disconnect", "remove"]);
    expect(actions({ state: "failed", authKind: "api-key", keySaved: true })).toEqual([
      "test",
      "disconnect",
      "remove",
    ]);
  });

  it("describes what agents can do, safest first, and never shows a missing key", () => {
    expect(
      connectorPermissionKinds(
        definition({ kindHints: ["delete", "other", "read", "send", "read"] }),
      ),
    ).toEqual(["read", "send", "delete", "other"]);
    // Every kind the protocol allows has copy, including the one the old line lacked ("other").
    for (const kind of ConnectorRiskKindSchema.options) {
      expect(hasConnectorCopy(permissionTextKey(kind)), kind).toBe(true);
    }
  });

  it("reads scopes as sentences when known and by their own name otherwise", () => {
    const known = connectorScopeLabel("https://www.googleapis.com/auth/gmail.readonly");
    expect(known).toEqual({ key: "scope_gmail_readonly", raw: "gmail.readonly" });
    expect(hasConnectorCopy(known.key!)).toBe(true);
    expect(connectorScopeLabel("https://www.googleapis.com/auth/gmail.send")).toEqual({
      raw: "gmail.send",
    });
    expect(connectorScopeLabel("repo")).toEqual({ raw: "repo" });
    for (const scope of [
      "gmail.readonly",
      "gmail.compose",
      "gmail.modify",
      "drive.readonly",
      "drive.file",
      "calendar.calendarlist.readonly",
      "calendar.events.freebusy",
      "calendar.events.readonly",
      "calendar.events",
    ]) {
      expect(
        connectorScopeLabel(`https://www.googleapis.com/auth/${scope}`).key,
        scope,
      ).toBeTruthy();
    }
  });

  it("points to the console that issues the client", () => {
    const google = definition({
      endpoint: { kind: "mcp", transport: "http", url: "https://gmailmcp.googleapis.com/mcp/v1" },
    });
    expect(isGoogleConnector(google)).toBe(true);
    expect(connectorClientConsoleUrl(google)).toBe(
      "https://console.cloud.google.com/apis/credentials",
    );
    expect(connectorClientConsoleUrl(definition())).toBe("https://github.com/settings/developers");
    // An unknown vendor falls back to its own guide rather than a guessed address.
    expect(
      connectorClientConsoleUrl(definition({ id: "acme", docsUrl: "https://acme.test/mcp" })),
    ).toBe("https://acme.test/mcp");
  });

  it("shows only the host of the vendor endpoint and key page", () => {
    expect(connectorHost(definition())).toBe("api.githubcopilot.com");
    expect(connectorKeyHintHost(definition())).toBe("github.com");
    expect(
      connectorHost(
        definition({ endpoint: { kind: "http", baseUrl: "https://mcp.notion.com/v1" } }),
      ),
    ).toBe("mcp.notion.com");
  });

  it("keeps a diagnostic code when no dedicated sentence is shipped", () => {
    const translate = (key: string, values?: Record<string, unknown>) =>
      values?.code ? `${key}:${String(values.code)}` : key;
    expect(connectorErrorText(translate, "CONNECTOR_OAUTH_FAILED")).toBe(
      "connectors.errorWithCode:CONNECTOR_OAUTH_FAILED",
    );
    expect(connectorErrorText(translate, undefined)).toBe("");
  });

  it("replaces one account and leaves others untouched", () => {
    const notion = row({ id: "notion", name: "Notion" });
    const rows = [row(), notion];
    const next = replaceConnectorRow(
      rows,
      account({ state: "connected", verified: true, keySaved: true }),
    );
    expect(next[0]!.account.state).toBe("connected");
    expect(next[1]).toBe(notion);
  });
});

describe("sign-in options and catalogue links", () => {
  const ownClient = definition({ authKinds: ["oauth2"], requiresOwnOAuthClient: true });
  const fields = (patch: Partial<ConnectorConnectFields> = {}): ConnectorConnectFields => ({
    mode: "oauth2",
    key: "",
    clientId: "",
    clientSecret: "",
    port: { kind: "none" },
    reusingKeptClient: false,
    oauthOptions: true,
    ...patch,
  });

  it("reads the optional port: empty, valid, or refused", () => {
    expect(parseCallbackPort("  ")).toEqual({ kind: "none" });
    expect(parseCallbackPort(" 53682 ")).toEqual({ kind: "port", port: 53682 });
    expect(parseCallbackPort("1024")).toEqual({ kind: "port", port: 1024 });
    expect(parseCallbackPort("65535")).toEqual({ kind: "port", port: 65535 });
    for (const text of ["80", "1023", "65536", "5368.2", "-1", "1e4", "abc", "123456"])
      expect(parseCallbackPort(text), text).toEqual({ kind: "invalid" });
  });

  it("shows the exact return address only for a fixed port", () => {
    expect(connectorRedirectAddress()).toBe("http://127.0.0.1/callback");
    expect(connectorRedirectAddress(53682)).toBe("http://127.0.0.1:53682/callback");
  });

  it("builds the connect request, sending new fields only to a host that takes them", () => {
    const port = { kind: "port", port: 53682 } as const;
    expect(connectorConnectRequest(ownClient, fields({ clientId: " id ", port }))).toEqual({
      action: "connect",
      clientId: "id",
      callbackPort: 53682,
    });
    expect(
      connectorConnectRequest(ownClient, fields({ clientId: "id", port, oauthOptions: false })),
    ).toEqual({ action: "connect", clientId: "id" });
    expect(
      connectorConnectRequest(ownClient, fields({ reusingKeptClient: true, oauthOptions: false })),
    ).toBeNull();
    expect(connectorConnectRequest(ownClient, fields({ reusingKeptClient: true, port }))).toEqual({
      action: "connect",
      reuseClient: true,
      callbackPort: 53682,
    });
    // An invalid port is never sent and holds the action back.
    expect(
      connectorConnectRequest(ownClient, fields({ clientId: "id", port: { kind: "invalid" } })),
    ).toBeNull();
    // No client and nothing kept: not ready.
    expect(connectorConnectRequest(ownClient, fields())).toBeNull();
    // An app that registers its own client never gets a port or a reuse flag.
    expect(
      connectorConnectRequest(definition(), fields({ port, reusingKeptClient: true })),
    ).toEqual({ action: "connect" });
    expect(connectorConnectRequest(definition(), fields({ mode: "key", key: " k " }))).toEqual({
      action: "connect",
      key: "k",
    });
  });

  it("reuses a kept client only when the host advertises it and still holds one", () => {
    const kept = account({ clientId: "id", clientReusable: true });
    expect(connectorClientKept(ownClient, kept, true)).toBe(true);
    expect(connectorClientKept(ownClient, kept, false)).toBe(false);
    expect(connectorClientKept(ownClient, { ...kept, clientReusable: false }, true)).toBe(false);
    expect(connectorClientKept(ownClient, { ...kept, clientId: undefined }, true)).toBe(false);
    expect(connectorClientKept(definition(), kept, true)).toBe(false);
  });

  it("opens the catalogue's console link, else the app's own for an older host", () => {
    expect(connectorClientConsoleUrl(definition({ consoleUrl: "https://example.com/apps" }))).toBe(
      "https://example.com/apps",
    );
    expect(connectorClientConsoleUrl(definition())).toBe("https://github.com/settings/developers");
    // Defence in depth: a non-https link never opens, even if it reached the app.
    expect(connectorClientConsoleUrl(definition({ consoleUrl: "http://example.com/apps" }))).toBe(
      "https://github.com/settings/developers",
    );
    expect(
      connectorClientConsoleUrl(definition({ id: "acme", consoleUrl: "javascript:alert(1)" })),
    ).toBe("https://docs.github.com/mcp");
  });
});

describe("short-code sign-in", () => {
  const definition = {
    id: "github",
    name: "GitHub",
    category: "Code",
    description: "Repositories.",
    docsUrl: "https://docs.github.com",
    source: "test",
    monogram: "GH",
    availability: "general",
    authKinds: ["oauth2", "api-key"],
    requiresOwnOAuthClient: true,
    scopes: [],
    endpoint: { kind: "mcp", transport: "http", url: "https://api.githubcopilot.com/mcp/" },
    apiKey: {
      header: "authorization-bearer",
      hintUrl: "https://github.com/settings/tokens",
      testUrl: null,
    },
    kindHints: ["read"],
  } satisfies Parameters<typeof connectorAuthModes>[0];
  const account = {
    connectorId: "github",
    state: "not-connected",
    verified: false,
    keySaved: false,
    managedServer: false,
  } as const;

  it("is hidden until the host offers it", () => {
    expect(connectorAuthModes(definition, account)).toEqual(["oauth2", "key"]);
    expect(connectorAuthModes(definition, { ...account, deviceSignIn: {} })).toEqual([
      "device",
      "key",
    ]);
  });

  it("is one step and needs nothing typed", () => {
    expect(connectorSetupSteps(definition, "device")).toEqual([{ id: "device" }]);
    expect(
      connectorConnectRequest(definition, {
        mode: "device",
        key: "",
        clientId: "",
        clientSecret: "",
        port: { kind: "none" },
        reusingKeptClient: false,
        oauthOptions: true,
      }),
    ).toEqual({ action: "connect", deviceSignIn: true });
  });
});
