import { describe, expect, it } from "vitest";
import type { ConnectorAccountSummary, ConnectorRow } from "@getpaseo/protocol/connectors";
import {
  connectorErrorText,
  connectorHost,
  connectorKeyHintHost,
  connectorRequirements,
  connectorStatus,
  filterConnectorRows,
  replaceConnectorRow,
  riskTextKey,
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

  it("shows vendor requirements without inventing any", () => {
    expect(connectorRequirements(definition())).toEqual([
      { key: "keyAt", values: { host: "github.com" } },
    ]);
    const slack = definition({
      id: "slack",
      name: "Slack",
      availability: "requires-app-registration",
      requiresOwnOAuthClient: true,
      authKinds: ["oauth2"],
      apiKey: null,
    });
    expect(connectorRequirements(slack).map((entry) => entry.key)).toEqual([
      "appRegistration",
      "ownOAuth",
    ]);
    const preview = definition({ availability: "preview", apiKey: null, authKinds: ["oauth2"] });
    expect(connectorRequirements(preview).map((entry) => entry.key)).toEqual(["preview"]);
    expect(
      connectorRequirements(definition({ availability: "general", apiKey: null })).map(
        (entry) => entry.key,
      ),
    ).toEqual([]);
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
    expect(riskTextKey("credential_change")).toBe("risk_credential_change");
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
