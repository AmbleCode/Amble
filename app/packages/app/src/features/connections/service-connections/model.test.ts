import { describe, expect, test } from "vitest";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import {
  SERVICE_CONNECTION_SEARCH_THRESHOLD,
  countInstalledConnections,
  filterServiceConnections,
  filterServiceConnectionsByView,
  groupServiceConnections,
  isInstalledConnection,
  serviceConnectionAction,
  serviceConnectionBadge,
  serviceConnectionUnavailableReasonKey,
  showsServiceConnectionSearch,
  toIntegrationConnectionProvider,
} from "./model";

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

describe("groupServiceConnections", () => {
  test("keeps only non-empty categories in protocol order", () => {
    const groups = groupServiceConnections([
      connection({ providerId: "github", displayName: "GitHub", category: "projects" }),
      connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
    ]);
    expect(groups.map((group) => group.category)).toEqual(["email", "projects"]);
  });

  test("puts connected services first inside a category and leads with connected categories", () => {
    const groups = groupServiceConnections([
      connection({ providerId: "notion", displayName: "Notion", category: "files" }),
      connection({
        providerId: "google-drive",
        displayName: "Google Drive",
        category: "files",
        status: "connected",
      }),
      connection({ providerId: "gmail", displayName: "Gmail", category: "email" }),
      connection({
        providerId: "outlook",
        displayName: "Outlook Mail",
        category: "email",
        status: "connected",
      }),
    ]);
    expect(groups.map((group) => group.category)).toEqual(["email", "files"]);
    expect(groups[0]?.connections.map((entry) => entry.providerId)).toEqual(["outlook", "gmail"]);
    expect(groups[1]?.connections.map((entry) => entry.providerId)).toEqual([
      "google-drive",
      "notion",
    ]);
  });

  test("orders by status then display name without dropping a duplicate status", () => {
    const groups = groupServiceConnections([
      connection({ providerId: "a", displayName: "Zed", category: "projects" }),
      connection({ providerId: "b", displayName: "Alpha", category: "projects" }),
      connection({
        providerId: "c",
        displayName: "Reauth",
        category: "projects",
        status: "needs_reauth",
      }),
      connection({
        providerId: "d",
        displayName: "Gone",
        category: "projects",
        status: "unavailable",
      }),
    ]);
    expect(groups[0]?.connections.map((entry) => entry.providerId)).toEqual(["c", "b", "a", "d"]);
  });
});

describe("filterServiceConnections", () => {
  const entries = [
    connection({
      providerId: "gmail",
      displayName: "Gmail",
      category: "email",
      accountLabel: "ada@example.com",
    }),
    connection({ providerId: "github", displayName: "GitHub", category: "projects" }),
  ];

  test("matches the display name, provider id, category and public account label", () => {
    expect(filterServiceConnections(entries, "ada@example")).toEqual([entries[0]]);
    expect(filterServiceConnections(entries, "GITHUB")).toEqual([entries[1]]);
    expect(filterServiceConnections(entries, "email")).toEqual([entries[0]]);
    expect(filterServiceConnections(entries, "projects")).toEqual([entries[1]]);
  });

  test("matches the provider family beyond the display name", () => {
    expect(filterServiceConnections(entries, "google")).toEqual([entries[0]]);
    expect(
      filterServiceConnections(
        [connection({ providerId: "outlook", displayName: "Outlook Mail" })],
        "microsoft",
      ),
    ).toHaveLength(1);
  });

  test("an empty or whitespace query keeps every service", () => {
    expect(filterServiceConnections(entries, "")).toEqual(entries);
    expect(filterServiceConnections(entries, "   ")).toEqual(entries);
  });
});

describe("search threshold", () => {
  test("appears only once the list exceeds the short scan", () => {
    const entries = Array.from({ length: SERVICE_CONNECTION_SEARCH_THRESHOLD }, (_, index) =>
      connection({ providerId: `service-${index}` }),
    );
    expect(showsServiceConnectionSearch(entries)).toBe(false);
    expect(showsServiceConnectionSearch([...entries, connection({ providerId: "extra" })])).toBe(
      true,
    );
  });
});

describe("installed versus available", () => {
  const entries = [
    connection({ providerId: "gmail", status: "connected" }),
    connection({ providerId: "github", status: "not_connected" }),
    connection({ providerId: "slack", status: "needs_reauth" }),
    connection({ providerId: "notion", status: "unavailable" }),
  ];

  test("installed means the host reports an active authorization", () => {
    expect(entries.filter(isInstalledConnection).map((entry) => entry.providerId)).toEqual([
      "gmail",
    ]);
    expect(countInstalledConnections(entries)).toBe(1);
  });

  test("the Connected view keeps installed services only and the All view keeps every one", () => {
    expect(
      filterServiceConnectionsByView(entries, "connected").map((entry) => entry.providerId),
    ).toEqual(["gmail"]);
    expect(filterServiceConnectionsByView(entries, "all")).toHaveLength(4);
  });
});

describe("row presentation", () => {
  test("names each action and state", () => {
    expect(serviceConnectionAction(connection({ providerId: "a", status: "connected" }))).toBe(
      "disconnect",
    );
    expect(serviceConnectionAction(connection({ providerId: "a", status: "needs_reauth" }))).toBe(
      "reconnect",
    );
    expect(serviceConnectionAction(connection({ providerId: "a", status: "not_connected" }))).toBe(
      "connect",
    );
    expect(serviceConnectionAction(connection({ providerId: "a", status: "unavailable" }))).toBe(
      "unavailable",
    );
  });

  test("labels every status chip so colour is never the only signal", () => {
    expect(serviceConnectionBadge("connected", false)).toEqual({
      labelKey: "serviceConnections.status.connected",
      variant: "success",
    });
    expect(serviceConnectionBadge("not_connected", false).variant).toBe("muted");
    expect(serviceConnectionBadge("needs_reauth", false).variant).toBe("warning");
    expect(serviceConnectionBadge("unavailable", false).variant).toBe("error");
    expect(serviceConnectionBadge("connected", true)).toEqual({
      labelKey: "serviceConnections.status.waiting",
      variant: "warning",
    });
  });

  test("maps every unavailable reason and tolerates an unknown future reason", () => {
    expect(serviceConnectionUnavailableReasonKey("oauth_not_configured")).toBe(
      "serviceConnections.unavailableReasons.oauthNotConfigured",
    );
    expect(serviceConnectionUnavailableReasonKey("host_unsupported")).toBe(
      "serviceConnections.unavailableReasons.hostUnsupported",
    );
    expect(serviceConnectionUnavailableReasonKey("not_implemented")).toBe(
      "serviceConnections.unavailableReasons.notImplemented",
    );
    expect(serviceConnectionUnavailableReasonKey(undefined)).toBeNull();
  });

  test("maps every token provider the remove RPC accepts", () => {
    expect(toIntegrationConnectionProvider("slack")).toBe("slack");
    expect(toIntegrationConnectionProvider("gitlab")).toBe("gitlab");
    expect(toIntegrationConnectionProvider("jira")).toBe("jira");
    expect(toIntegrationConnectionProvider("figma")).toBe("figma");
    expect(toIntegrationConnectionProvider("gmail")).toBeNull();
    expect(toIntegrationConnectionProvider("future-token-service")).toBeNull();
  });
});
