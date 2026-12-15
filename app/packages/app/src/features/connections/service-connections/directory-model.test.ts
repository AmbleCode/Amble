import { describe, expect, test } from "vitest";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import { groupConnectionEntries, needsAttention, type ConnectionEntry } from "./directory-model";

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

function entry(summary: ServiceConnectionSummary): ConnectionEntry {
  return {
    id: summary.providerId,
    name: summary.displayName,
    connection: summary,
    agentApp: null,
  };
}

describe("needsAttention", () => {
  test("is true only when the saved authorisation lapsed", () => {
    expect(needsAttention(entry(connection({ providerId: "slack", status: "needs_reauth" })))).toBe(
      true,
    );
    expect(needsAttention(entry(connection({ providerId: "slack", status: "connected" })))).toBe(
      false,
    );
    expect(
      needsAttention(entry(connection({ providerId: "slack", status: "not_connected" }))),
    ).toBe(false);
  });
});

describe("groupConnectionEntries", () => {
  test("leads with the category holding a connection that needs re-authorising", () => {
    const groups = groupConnectionEntries([
      entry(
        connection({
          providerId: "google-drive",
          displayName: "Google Drive",
          category: "files",
          status: "connected",
        }),
      ),
      entry(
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
      entry(
        connection({
          providerId: "google-drive",
          displayName: "Google Drive",
          category: "files",
          status: "connected",
        }),
      ),
      entry(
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
