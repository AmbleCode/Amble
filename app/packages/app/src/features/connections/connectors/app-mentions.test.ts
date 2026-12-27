import { describe, expect, it } from "vitest";
import type { ConnectorAccountState, ConnectorRow } from "@getpaseo/protocol/connectors";
import { matchMentionApps, mentionAppActionKey } from "./app-mentions";

function row(
  id: string,
  name: string,
  state: ConnectorAccountState = "not-connected",
  featuredRank?: number,
): ConnectorRow {
  return {
    definition: {
      id,
      name,
      category: "Test",
      description: "An app.",
      docsUrl: "https://example.com/docs",
      source: "test",
      monogram: "T",
      availability: "general",
      authKinds: ["oauth2"],
      requiresOwnOAuthClient: false,
      scopes: [],
      endpoint: { kind: "mcp", transport: "http", url: "https://example.com/mcp" },
      apiKey: null,
      kindHints: ["read"],
      ...(featuredRank ? { featuredRank } : {}),
    },
    account: {
      connectorId: id,
      state,
      verified: state === "connected",
      keySaved: false,
      managedServer: false,
    },
  };
}

const rows = [
  row("github", "GitHub", "not-connected", 1),
  row("gitlab", "GitLab", "connected"),
  row("gmail", "Gmail"),
  row("google-drive", "Google Drive"),
  row("google-calendar", "Google Calendar"),
];
const ids = (query: string) => matchMentionApps(rows, query).map((item) => item.definition.id);

describe("matchMentionApps", () => {
  it("waits for two characters", () => {
    expect(ids("")).toEqual([]);
    expect(ids("g")).toEqual([]);
  });

  it("matches the start of any word, ignoring case", () => {
    expect(ids("DRIVE")).toEqual(["google-drive"]);
    expect(ids("google dr")).toEqual(["google-drive"]);
    expect(ids("mail")).toEqual([]);
  });

  it("puts connected apps first, then the catalogue's order", () => {
    expect(ids("git")).toEqual(["gitlab", "github"]);
  });

  it("stops matching once the text moves past the name, and for paths", () => {
    expect(ids("gmail ")).toEqual([]);
    expect(ids("gmail please")).toEqual([]);
    expect(ids("git/config")).toEqual([]);
  });

  it("leaves out apps Amble cannot connect", () => {
    const http = row("gitx", "Gitx");
    http.definition.endpoint = { kind: "http", baseUrl: "https://example.com" };
    const keyless = row("gity", "Gity");
    keyless.definition.authKinds = ["api-key"];
    expect(matchMentionApps([http, keyless], "git")).toEqual([]);
  });
});

describe("mentionAppActionKey", () => {
  it("offers an action for every state but connected", () => {
    expect(
      (["not-connected", "needs-sign-in", "failed", "pending", "connected"] as const).map((state) =>
        mentionAppActionKey(row("gmail", "Gmail", state).account),
      ),
    ).toEqual(["connect", "signInAgain", "signInAgain", "checkSignIn", null]);
  });
});
