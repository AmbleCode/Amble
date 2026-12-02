import { describe, expect, test } from "vitest";
import { ContextReadError } from "../context-reader/index.js";
import { fetchJiraContext, jiraText } from "./context-client.js";
import { jiraAuthorization, parseJiraIssueLink } from "./context-links.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const ISSUE_URL = "https://acme.atlassian.net/browse/PROJ-12";

describe("parseJiraIssueLink", () => {
  test.each([
    [ISSUE_URL, "https://acme.atlassian.net", "PROJ-12"],
    [
      "https://acme.atlassian.net/jira/software/projects/PROJ/boards/1/issues/PROJ-12",
      "https://acme.atlassian.net",
      "PROJ-12",
    ],
    [
      "https://acme.atlassian.net/jira/core/projects/proj/issues/proj-7",
      "https://acme.atlassian.net",
      "PROJ-7",
    ],
  ])("accepts %s", (url, site, key) => {
    expect(parseJiraIssueLink(url)).toEqual({ site, key });
  });

  test.each([
    "http://acme.atlassian.net/browse/PROJ-12",
    "https://acme.example.com/browse/PROJ-12",
    "https://acme.atlassian.net.evil.test/browse/PROJ-12",
    "https://acme.atlassian.net:8443/browse/PROJ-12",
    "https://acme.atlassian.net/browse/12",
    "https://acme.atlassian.net/browse/proj-12/extra",
    "https://acme.atlassian.net/secure/Dashboard.jspa",
  ])("refuses %s", (url) => {
    expect(parseJiraIssueLink(url)).toBeNull();
  });

  test("uses HTTP Basic for email:api_token and Bearer for a scoped token", () => {
    expect(jiraAuthorization("ada@example.com:secret")).toBe(
      `Basic ${Buffer.from("ada@example.com:secret").toString("base64")}`,
    );
    expect(jiraAuthorization("scoped-token")).toBe("Bearer scoped-token");
  });
});

describe("jiraText", () => {
  test("flattens Atlassian Document Format text nodes", () => {
    expect(
      jiraText({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "First line" }] },
          { type: "paragraph", content: [{ type: "text", text: "Second line" }] },
        ],
      }),
    ).toBe("First line\nSecond line\n\n");
  });

  test("accepts the plain-string description older field shapes use", () => {
    expect(jiraText("Plain description")).toBe("Plain description");
  });

  test("stops at the depth limit instead of recursing without bound", () => {
    let node: Record<string, unknown> = { type: "text", text: "bottom" };
    for (let index = 0; index < 20; index += 1) node = { type: "paragraph", content: [node] };
    const result = jiraText(node);
    expect(result).not.toContain("bottom");
    expect(result.length).toBeLessThanOrEqual(32_000);
  });
});

describe("fetchJiraContext", () => {
  test("formats description and comments and keeps the fixed site origin", async () => {
    const urls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      urls.push(input.toString());
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer scoped-token");
      if (urls.length === 1)
        return json({
          id: "10001",
          key: "PROJ-12",
          fields: {
            summary: "Deploy fails",
            description: { type: "doc", content: [{ type: "text", text: "Rollback needed." }] },
            created: "2026-10-01T10:00:00.000Z",
            status: { name: "Open" },
            reporter: { displayName: "Ada" },
            project: { key: "PROJ", name: "Build" },
          },
        });
      return json({
        total: 1,
        comments: [
          {
            id: "c1",
            body: { type: "doc", content: [{ type: "text", text: "Reverted." }] },
            created: "2026-10-02T10:00:00.000Z",
            author: { displayName: "Grace" },
          },
        ],
      });
    };
    const context = await fetchJiraContext({
      token: "scoped-token",
      link: parseJiraIssueLink(ISSUE_URL)!,
      fetchImpl,
    });
    expect(context.title).toBe("Jira PROJ-12: Deploy fails [Open]");
    expect(context.markdown).toContain("Rollback needed.");
    expect(context.markdown).toContain("Reverted.");
    expect(context.messageCount).toBe(2);
    expect(
      urls.every((url) => url.startsWith("https://acme.atlassian.net/rest/api/3/issue/PROJ-12")),
    ).toBe(true);
  });

  test("maps a forbidden credential and an unknown issue", async () => {
    await expect(
      fetchJiraContext({
        token: "t",
        link: parseJiraIssueLink(ISSUE_URL)!,
        fetchImpl: async () => json({ errorMessages: [] }, 403),
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      fetchJiraContext({
        token: "t",
        link: parseJiraIssueLink(ISSUE_URL)!,
        fetchImpl: async () => json({ errorMessages: [] }, 404),
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  test("rejects a response for a different issue key", async () => {
    const fetchImpl: typeof fetch = async () =>
      json({
        id: "1",
        key: "PROJ-1",
        fields: {
          summary: "Other",
          description: null,
          created: "2026-10-01T10:00:00.000Z",
          status: null,
          reporter: null,
          project: null,
        },
      });
    await expect(
      fetchJiraContext({ token: "t", link: parseJiraIssueLink(ISSUE_URL)!, fetchImpl }),
    ).rejects.toBeInstanceOf(ContextReadError);
    await expect(
      fetchJiraContext({ token: "t", link: parseJiraIssueLink(ISSUE_URL)!, fetchImpl }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
