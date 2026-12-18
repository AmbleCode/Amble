import { describe, expect, it, test } from "vitest";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import {
  POPULAR_APP_LIMIT,
  groupConnectionEntries,
  mergeConnectionEntries,
  needsAttention,
  popularAppIds,
  popularEntries,
  type ConnectionEntry,
} from "./directory-model";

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

const ranked = (id: string, featuredRank: number): ConnectionEntry => {
  const entry = agentApp(id, "not-connected");
  return {
    ...entry,
    agentApp: { ...entry.agentApp!, definition: { ...entry.agentApp!.definition, featuredRank } },
  };
};

const accountOnly = (providerId: string): ServiceConnectionSummary => ({
  providerId,
  displayName: providerId,
  category: "messaging",
  authKind: "oauth",
  status: "not_connected",
});

const ids = (entries: readonly ConnectionEntry[]) => entries.map((entry) => entry.id);

describe("suggested apps from the host catalogue's ranks", () => {
  it("an entry with an agent app has the connector's id, so a rank always finds it", () => {
    const row = ranked("gmail", 1).agentApp!;
    const merged = mergeConnectionEntries(
      [{ ...accountOnly("gmail"), displayName: "Gmail" }],
      [row, ranked("linear", 2).agentApp!],
    );
    for (const entry of merged) expect(entry.id).toBe(entry.agentApp?.definition.id);
    expect(ids(popularEntries(merged))).toEqual(["gmail", "linear"]);
  });

  it("an older host, with no ranks, gives exactly today's row", () => {
    const entries = mergeConnectionEntries(
      [accountOnly("slack")],
      ["linear", "notion", "github", "google-drive", "google-calendar", "gmail"].map(
        (id) => agentApp(id, "not-connected").agentApp!,
      ),
    );
    expect(ids(popularEntries(entries))).toEqual([
      "gmail",
      "google-calendar",
      "google-drive",
      "slack",
      "github",
      "notion",
    ]);
  });

  it("follows the host's order, not the app's", () => {
    const entries = [ranked("gmail", 3), ranked("notion", 1), ranked("github", 2)];
    expect(ids(popularEntries(entries))).toEqual(["notion", "github", "gmail"]);
  });

  it("a host ranking fewer than six fills the rest from the app's list, account-only apps included", () => {
    const entries = mergeConnectionEntries(
      [accountOnly("slack")],
      [
        ranked("linear", 1).agentApp!,
        ranked("gmail", 2).agentApp!,
        agentApp("notion", "not-connected").agentApp!,
      ],
    );
    // Slack is only an account connection here, which the connector catalogue cannot rank.
    expect(ids(popularEntries(entries))).toEqual(["linear", "gmail", "slack", "notion"]);
  });

  it("skips ranked apps the host does not list or that are already set up, and still caps the row", () => {
    const entries = [
      ...["a", "b", "c", "d", "e", "f", "g"].map((id, index) => ranked(id, index + 2)),
      {
        ...ranked("gmail", 1),
        agentApp: {
          ...ranked("gmail", 1).agentApp!,
          account: {
            ...ranked("gmail", 1).agentApp!.account,
            state: "connected" as const,
            verified: true,
          },
        },
      },
    ];
    const row = ids(popularEntries(entries));
    expect(row).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(row).toHaveLength(POPULAR_APP_LIMIT);
  });

  it("a fallback id with no entry is skipped, since the host never sends an app it hides", () => {
    // The host strips hidden apps (and their ranks) from the catalogue; the app has no
    // separate listed check, so a missing entry is how an unlisted app stays out of the row.
    expect(popularAppIds([ranked("gmail", 1)])).toContain("slack");
    expect(ids(popularEntries([ranked("gmail", 1)]))).toEqual(["gmail"]);
  });
});

function connection(
  patch: Partial<ServiceConnectionSummary> & Pick<ServiceConnectionSummary, "providerId">,
): ServiceConnectionSummary {
  return {
    displayName: patch.providerId,
    category: "files",
    authKind: "oauth",
    status: "not_connected",
    ...patch,
  };
}

function connectionEntry(summary: ServiceConnectionSummary): ConnectionEntry {
  return {
    id: summary.providerId,
    name: summary.displayName,
    connection: summary,
    agentApp: null,
  };
}

describe("needsAttention", () => {
  test("is true only when the saved authorisation lapsed", () => {
    expect(
      needsAttention(connectionEntry(connection({ providerId: "slack", status: "needs_reauth" }))),
    ).toBe(true);
    expect(
      needsAttention(connectionEntry(connection({ providerId: "slack", status: "connected" }))),
    ).toBe(false);
    expect(
      needsAttention(connectionEntry(connection({ providerId: "slack", status: "not_connected" }))),
    ).toBe(false);
  });
});

describe("groupConnectionEntries", () => {
  test("leads with the category holding a connection that needs re-authorising", () => {
    const groups = groupConnectionEntries([
      connectionEntry(
        connection({
          providerId: "google-drive",
          displayName: "Google Drive",
          category: "files",
          status: "connected",
        }),
      ),
      connectionEntry(
        connection({
          providerId: "gmail",
          displayName: "Gmail",
          category: "email",
          status: "needs_reauth",
        }),
      ),
    ]);

    expect(groups.map((group) => group.category)).toEqual(["email", "files"]);
  });

  test("puts the broken account above a working one in the same category", () => {
    const groups = groupConnectionEntries([
      connectionEntry(
        connection({
          providerId: "google-drive",
          displayName: "Google Drive",
          category: "files",
          status: "connected",
        }),
      ),
      connectionEntry(
        connection({
          providerId: "notion",
          displayName: "Notion",
          category: "files",
          status: "needs_reauth",
        }),
      ),
    ]);

    expect(groups[0]?.entries.map((item) => item.id)).toEqual(["notion", "google-drive"]);
  });
});
