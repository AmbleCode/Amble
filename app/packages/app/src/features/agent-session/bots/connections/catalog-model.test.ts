import { describe, expect, it } from "vitest";
import { CONNECTION_CATALOG } from "./catalog";
import { buildCatalogGroups } from "./catalog-model";

const rows = (groups: ReturnType<typeof buildCatalogGroups>) => groups.flatMap((g) => g.rows);
const find = (groups: ReturnType<typeof buildCatalogGroups>, id: string) =>
  rows(groups).find((r) => r.entry.id === id)!;

describe("connection catalog", () => {
  it("has unique ids and covers the requested apps", () => {
    const ids = CONNECTION_CATALOG.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of [
      "gmail",
      "google-calendar",
      "google-drive",
      "slack",
      "github",
      "notion",
      "linear",
      "jira",
      "asana",
      "trello",
      "hubspot",
      "salesforce",
      "stripe",
      "discord",
      "dropbox",
      "figma",
      "airtable",
      "zoom",
      "shopify",
      "x",
    ])
      expect(ids).toContain(id);
  });

  it("never reports registered without a matching host server", () => {
    const groups = buildCatalogGroups([], "");
    expect(rows(groups).every((r) => r.status === "not-set-up" && r.serverName === null)).toBe(
      true,
    );
  });

  it("matches registered servers by name and keeps disabled distinct", () => {
    const groups = buildCatalogGroups(
      [
        { name: "github-mcp", enabled: true },
        { name: "Slack_Workspace", enabled: false },
      ],
      "",
    );
    expect(find(groups, "github")).toMatchObject({
      status: "registered",
      serverName: "github-mcp",
    });
    expect(find(groups, "slack")).toMatchObject({ status: "disabled" });
    expect(find(groups, "notion").status).toBe("not-set-up");
  });

  it("does not match the short X entry inside unrelated names", () => {
    const groups = buildCatalogGroups([{ name: "linux-box", enabled: true }], "");
    expect(find(groups, "x").status).toBe("not-set-up");
    const twitter = buildCatalogGroups([{ name: "twitter-api", enabled: true }], "");
    expect(find(twitter, "x").status).toBe("registered");
  });

  it("filters by name, alias or category and drops empty groups", () => {
    const byName = buildCatalogGroups([], "git");
    expect(
      rows(byName)
        .map((r) => r.entry.id)
        .sort(),
    ).toEqual(["github", "gitlab"]);
    expect(buildCatalogGroups([], "email").some((g) => g.id === "email-calendar")).toBe(true);
    expect(buildCatalogGroups([], "zzzz")).toEqual([]);
  });
});
