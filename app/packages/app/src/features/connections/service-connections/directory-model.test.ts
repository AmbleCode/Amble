import { describe, expect, it } from "vitest";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import { POPULAR_APP_LIMIT, popularEntries, type ConnectionEntry } from "./directory-model";

const agentApp = (id: string, state: ConnectorRow["account"]["state"]): ConnectionEntry => ({
  id,
  name: id,
  connection: null,
  agentApp: {
    definition: {
      id,
      name: id,
      category: "Work",
      description: "",
      docsUrl: "https://example.test",
      source: "",
      monogram: "XX",
      availability: "general",
      authKinds: ["oauth2"],
      requiresOwnOAuthClient: false,
      scopes: [],
      endpoint: { kind: "mcp", transport: "http", url: "https://example.test/mcp" },
      apiKey: null,
      kindHints: ["read"],
    },
    account: {
      connectorId: id,
      state,
      verified: state === "connected",
      keySaved: false,
      managedServer: false,
    },
  },
});

describe("suggested apps", () => {
  it("suggests the popular apps the host lists, in suggested order", () => {
    const entries = ["notion", "acme", "gmail", "github"].map((id) =>
      agentApp(id, "not-connected"),
    );
    expect(popularEntries(entries).map((entry) => entry.id)).toEqual(["gmail", "github", "notion"]);
  });

  it("leaves out an app that is connected or has a sign-in in progress", () => {
    const entries = [
      agentApp("gmail", "connected"),
      agentApp("slack", "pending"),
      agentApp("github", "needs-sign-in"),
      agentApp("notion", "not-connected"),
    ];
    expect(popularEntries(entries).map((entry) => entry.id)).toEqual(["notion"]);
  });

  it("shows no more than the limit", () => {
    const entries = [
      "gmail",
      "google-calendar",
      "google-drive",
      "slack",
      "github",
      "notion",
      "linear",
    ].map((id) => agentApp(id, "not-connected"));
    expect(popularEntries(entries)).toHaveLength(POPULAR_APP_LIMIT);
  });

  it("is empty when the host lists none of them", () => {
    expect(popularEntries([agentApp("acme", "not-connected")])).toEqual([]);
  });
});
