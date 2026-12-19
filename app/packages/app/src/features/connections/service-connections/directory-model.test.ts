import { describe, expect, test } from "vitest";
import type { ServiceConnectionSummary } from "@getpaseo/protocol/messages";
import {
  DIRECTORY_CHIP_ALL,
  DIRECTORY_CHIP_POPULAR,
  directoryChips,
  filterConnectionEntries,
  groupConnectionEntries,
  isPopularConnection,
  needsAttention,
  popularConnectionEntries,
  type ConnectionEntry,
} from "./directory-model";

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

test("labels popular apps", () => {
  expect(isPopularConnection(entry(connection({ providerId: "gmail" })))).toBe(true);
  expect(isPopularConnection(entry(connection({ providerId: "figma" })))).toBe(true);
  expect(isPopularConnection(entry(connection({ providerId: "jira" })))).toBe(false);
});

describe("directory chips", () => {
  const entries = [
    entry(connection({ providerId: "gmail", displayName: "Gmail", category: "email" })),
    entry(
      connection({ providerId: "slack", displayName: "Slack", category: "messaging" }),
    ),
    entry(
      connection({
        providerId: "github",
        displayName: "GitHub",
        category: "projects",
        status: "connected",
      }),
    ),
  ];

  test("offers All, Popular, and one chip for each category in view order", () => {
    const chips = directoryChips(entries, "all");
    expect(chips.map((chip) => chip.key)).toEqual([
      DIRECTORY_CHIP_ALL,
      DIRECTORY_CHIP_POPULAR,
      "projects",
      "email",
      "messaging",
    ]);
    expect(directoryChips(entries, "connected").map((chip) => chip.key)).toEqual([
      DIRECTORY_CHIP_ALL,
      DIRECTORY_CHIP_POPULAR,
      "projects",
    ]);
  });

  test("filters by Popular and by category while keeping the view and search", () => {
    expect(
      filterConnectionEntries(entries, "all", "", DIRECTORY_CHIP_POPULAR).map(
        (item) => item.id,
      ),
    ).toEqual(["gmail", "slack", "github"]);
    expect(
      filterConnectionEntries(entries, "all", "", "email").map((item) => item.id),
    ).toEqual(["gmail"]);
    expect(filterConnectionEntries(entries, "connected", "", "email")).toEqual([]);
    expect(filterConnectionEntries(entries, "all", "git", "projects").map((item) => item.id)).toEqual(
      ["github"],
    );
  });

  test("Popular keeps ranked order and leaves out apps that are not popular", () => {
    const popular = popularConnectionEntries([
      entry(connection({ providerId: "linkedin", category: "projects" })),
      entry(
        connection({
          providerId: "github",
          category: "projects",
          status: "connected",
        }),
      ),
      entry(connection({ providerId: "gmail", category: "email" })),
    ]);
    expect(popular.map((item) => item.id)).toEqual(["github", "gmail"]);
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
