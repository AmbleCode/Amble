import { describe, expect, it } from "vitest";
import type { ConnectorAccountSummary, ConnectorRow } from "@getpaseo/protocol/connectors";
import { ConnectorRiskKindSchema } from "@getpaseo/protocol/connectors";
import {
  connectorAuthModes,
  connectorClientConsoleUrl,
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
