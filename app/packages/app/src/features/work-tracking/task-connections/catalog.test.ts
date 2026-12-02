import { describe, expect, it } from "vitest";
import type { McpServerSummary } from "@getpaseo/protocol/mcp-registry";
import { taskConnectionCatalog, resolveTaskConnection, taskConnectionTarget } from "./catalog";

const github = taskConnectionCatalog[0]!;
const summary = (url: string, name = "work"): McpServerSummary => ({
  name,
  url,
  host: new URL(url).host,
  transport: "http",
  command: null,
  envNames: [],
  headerNames: ["Authorization"],
  alwaysLoad: false,
});

describe("task connection discovery", () => {
  it("recognizes renamed official endpoints but never treats a name as evidence", () => {
    const official = summary("https://api.githubcopilot.com/mcp/", "company-repositories");
    expect(resolveTaskConnection(github, [official])).toEqual(official);
    expect(resolveTaskConnection(github, [summary("https://example.com/mcp", "github")])).toEqual(
      null,
    );
  });
  it.each([
    "https://api.githubcopilot.com.evil.test/mcp",
    "http://api.githubcopilot.com/mcp",
    "https://user:secret@api.githubcopilot.com/mcp",
    "https://api.githubcopilot.com/other",
    "https://evil.test/?url=https://api.githubcopilot.com/mcp",
  ])("does not claim an unofficial endpoint: %s", (url) => {
    expect(resolveTaskConnection(github, [summary(url)])).toEqual(null);
  });
  it("reviews the existing saved entry without copying credentials", () => {
    const server = summary("https://api.githubcopilot.com/mcp/readonly");
    expect(taskConnectionTarget(github, [server])).toEqual({ mode: "edit", server });
  });
  it("opens a read-only draft with a free name and no credential values", () => {
    expect(taskConnectionTarget(github, [summary("https://example.com/mcp", "github")])).toEqual({
      mode: "add",
      suggestedName: "github-2",
      duplicateOf: {
        name: "github-2",
        transport: "http",
        url: "https://api.githubcopilot.com/mcp/readonly",
        host: "api.githubcopilot.com",
        command: null,
        envNames: [],
        headerNames: [],
        alwaysLoad: false,
      },
    });
  });
  it("offers documented Linear read-only access and defers Figma client approval", () => {
    expect(taskConnectionTarget(taskConnectionCatalog[1]!, [])).toMatchObject({
      duplicateOf: { url: "https://mcp.linear.app/mcp/readonly" },
    });
    expect(taskConnectionTarget(taskConnectionCatalog[2]!, [])).toEqual(null);
    const figma = summary("https://mcp.figma.com/mcp", "design");
    expect(taskConnectionTarget(taskConnectionCatalog[2]!, [figma])).toEqual({
      mode: "edit",
      server: figma,
    });
  });
});
