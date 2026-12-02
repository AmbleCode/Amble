import { describe, expect, test } from "vitest";
import { ContextReadError } from "../context-reader/index.js";
import { fetchSentryContext } from "./client.js";
import { parseSentryIssueLink } from "./links.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const ISSUE_ID = "1234567890";

describe("parseSentryIssueLink", () => {
  test.each([
    [`https://acme.sentry.io/issues/${ISSUE_ID}/`, ISSUE_ID],
    [`https://acme.sentry.io/issues/${ISSUE_ID}/?query=is%3Aunresolved`, ISSUE_ID],
    [`https://sentry.io/organizations/acme/issues/${ISSUE_ID}/`, ISSUE_ID],
    [`https://sentry.io/share/issue/${ISSUE_ID}/`, ISSUE_ID],
  ])("accepts %s", (url, issueId) => {
    expect(parseSentryIssueLink(url)).toEqual({ issueId });
  });

  test.each([
    "http://acme.sentry.io/issues/1/",
    "https://acme.example.com/issues/1/",
    "https://acme.sentry.io/issues/abc/",
    "https://acme.sentry.io/projects/acme/issues/1/",
    "https://acme.sentry.io/issues/",
  ])("refuses %s", (url) => {
    expect(parseSentryIssueLink(url)).toBeNull();
  });
});

describe("fetchSentryContext", () => {
  test("formats the issue summary and comments", async () => {
    const urls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      urls.push(input.toString());
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fake-token");
      if (urls.length === 1)
        return json({
          id: ISSUE_ID,
          title: "TypeError: undefined is not a function",
          culprit: "checkout.submit",
          level: "error",
          status: "unresolved",
          count: "42",
          userCount: 7,
          firstSeen: "2026-10-01T10:00:00Z",
          lastSeen: "2026-10-03T10:00:00Z",
          metadata: { value: "undefined is not a function", type: "TypeError" },
        });
      return json([
        {
          id: "c1",
          data: { text: "Reproduced on iOS." },
          dateCreated: "2026-10-02T10:00:00Z",
          user: { name: "Grace" },
        },
      ]);
    };
    const context = await fetchSentryContext({
      token: "fake-token",
      link: parseSentryIssueLink(`https://acme.sentry.io/issues/${ISSUE_ID}/`)!,
      fetchImpl,
    });
    expect(context.title).toBe("Sentry: TypeError: undefined is not a function");
    expect(context.markdown).toContain("Culprit: checkout.submit");
    expect(context.markdown).toContain("Events: 42");
    expect(context.markdown).toContain("Reproduced on iOS.");
    expect(context.messageCount).toBe(2);
    expect(urls[0]).toBe(`https://sentry.io/api/0/issues/${ISSUE_ID}/`);
    expect(urls[1]).toBe(`https://sentry.io/api/0/issues/${ISSUE_ID}/comments/`);
  });

  test("maps a rejected token and an inaccessible issue", async () => {
    await expect(
      fetchSentryContext({
        token: "t",
        link: parseSentryIssueLink(`https://acme.sentry.io/issues/${ISSUE_ID}/`)!,
        fetchImpl: async () => json({ detail: "Invalid token" }, 401),
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
    await expect(
      fetchSentryContext({
        token: "t",
        link: parseSentryIssueLink(`https://acme.sentry.io/issues/${ISSUE_ID}/`)!,
        fetchImpl: async () => json({ detail: "Not found" }, 404),
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  test("rejects a response for a different issue", async () => {
    const fetchImpl: typeof fetch = async () =>
      json({
        id: "999",
        title: "Other",
        culprit: null,
        level: null,
        status: null,
        count: null,
        userCount: null,
        firstSeen: null,
        lastSeen: null,
        metadata: null,
      });
    await expect(
      fetchSentryContext({
        token: "t",
        link: parseSentryIssueLink(`https://acme.sentry.io/issues/${ISSUE_ID}/`)!,
        fetchImpl,
      }),
    ).rejects.toBeInstanceOf(ContextReadError);
    await expect(
      fetchSentryContext({
        token: "t",
        link: parseSentryIssueLink(`https://acme.sentry.io/issues/${ISSUE_ID}/`)!,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});
