import { describe, expect, test } from "vitest";
import { ContextReadError } from "../context-reader/index.js";
import { fetchGitLabContext } from "./client.js";
import { parseGitLabDiscussionLink } from "./links.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const ISSUE_URL = "https://gitlab.com/acme/web/-/issues/12";

describe("parseGitLabDiscussionLink", () => {
  test.each([
    [ISSUE_URL, "acme/web", "issues", 12],
    ["https://gitlab.com/group/sub/web/-/merge_requests/4", "group/sub/web", "merge_requests", 4],
    ["https://gitlab.com/acme/web/-/issues/12#note_99", "acme/web", "issues", 12],
    ["https://gitlab.com/acme/web/-/issues/12/", "acme/web", "issues", 12],
  ])("accepts %s", (url, projectPath, kind, iid) => {
    expect(parseGitLabDiscussionLink(url)).toEqual({ projectPath, kind, iid });
  });

  test.each([
    "http://gitlab.com/acme/web/-/issues/12",
    "https://gitlab.example.com/acme/web/-/issues/12",
    "https://gitlab.com:8443/acme/web/-/issues/12",
    "https://user@gitlab.com/acme/web/-/issues/12",
    "https://gitlab.com/acme/web/-/issues/0",
    "https://gitlab.com/acme/web/-/blob/main/readme.md",
    "https://gitlab.com/-/issues/12",
    "https://gitlab.com/acme/web/issues/12",
  ])("refuses %s", (url) => {
    expect(parseGitLabDiscussionLink(url)).toBeNull();
  });
});

describe("fetchGitLabContext", () => {
  test("formats the description and notes in creation order", async () => {
    const urls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      urls.push(input.toString());
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fake-token");
      if (urls.length === 1)
        return json({
          iid: 12,
          title: "Broken build",
          description: "The pipeline fails.",
          web_url: ISSUE_URL,
          created_at: "2026-10-01T10:00:00Z",
          author: { name: "Ada" },
        });
      return json([
        {
          id: 1,
          body: "Fixed it.",
          created_at: "2026-10-02T10:00:00Z",
          system: false,
          author: null,
        },
        {
          id: 2,
          body: "added label",
          created_at: "2026-10-01T11:00:00Z",
          system: true,
          author: null,
        },
      ]);
    };
    const context = await fetchGitLabContext({
      token: "fake-token",
      link: parseGitLabDiscussionLink(ISSUE_URL)!,
      fetchImpl,
    });
    expect(context.title).toBe("GitLab acme/web #12: Broken build");
    expect(context.markdown).toContain("The pipeline fails.");
    expect(context.markdown).toContain("Fixed it.");
    expect(context.markdown).toContain("[system] added label");
    expect(context.messageCount).toBe(3);
    expect(context.truncated).toBe(false);
    expect(urls[0]).toBe("https://gitlab.com/api/v4/projects/acme%2Fweb/issues/12");
    expect(urls[1]).toContain("/notes?sort=asc&order_by=created_at&per_page=50");
  });

  test("maps a rejected token to an unauthorized read", async () => {
    const fetchImpl: typeof fetch = async () => json({ message: "401 Unauthorized" }, 401);
    await expect(
      fetchGitLabContext({ token: "bad", link: parseGitLabDiscussionLink(ISSUE_URL)!, fetchImpl }),
    ).rejects.toMatchObject({ code: "unauthorized" });
  });

  test("refuses a subject that does not match the linked project", async () => {
    const fetchImpl: typeof fetch = async () =>
      json({
        iid: 12,
        title: "Other",
        description: null,
        web_url: "https://gitlab.com/acme/other/-/issues/12",
        created_at: "2026-10-01T10:00:00Z",
        author: null,
      });
    await expect(
      fetchGitLabContext({ token: "t", link: parseGitLabDiscussionLink(ISSUE_URL)!, fetchImpl }),
    ).rejects.toBeInstanceOf(ContextReadError);
    await expect(
      fetchGitLabContext({ token: "t", link: parseGitLabDiscussionLink(ISSUE_URL)!, fetchImpl }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});
