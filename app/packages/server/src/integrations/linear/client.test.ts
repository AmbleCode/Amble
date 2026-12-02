import { describe, expect, test, vi } from "vitest";
import { fetchLinearContext, parseLinearIssueLink } from "./index.js";
import { LINEAR_CONTEXT_QUERY } from "./client.js";

const link = { workspace: "acme", identifier: "ENG-123" };
const issue = () => ({
  id: "issue-id",
  identifier: "ENG-123",
  title: "Fix the login",
  description: "Reproduce the bug",
  url: "https://linear.app/acme/issue/ENG-123/fix-the-login",
  createdAt: "2026-10-01T10:00:00.000Z",
  creator: { name: "Ada" },
  comments: {
    nodes: [
      {
        id: "comment-id",
        body: "Observed on mobile",
        createdAt: "2026-10-02T12:00:00.000Z",
        user: null,
      },
    ],
    pageInfo: { hasNextPage: false },
  },
});
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

describe("Linear documented context reader", () => {
  test("accepts copied issue/comment URLs and normalizes the identifier", () => {
    expect(
      parseLinearIssueLink("https://linear.app/acme/issue/eng-123/fix-login#comment-123"),
    ).toEqual(link);
  });
  test.each([
    "https://linear.app.evil.test/acme/issue/ENG-123",
    "http://linear.app/acme/issue/ENG-123",
    "https://token@linear.app/acme/issue/ENG-123",
    "https://linear.app:444/acme/issue/ENG-123",
    "https://linear.app/acme/project/ENG-123",
    "https://linear.app/acme/issue/ENG-123/slug/extra",
    "https://linear.app/acme/issue/%22injection",
    "https://linear.app/acme/issue/ENG-123%2fextra",
  ])("refuses hostile or unsupported link %s", (url) =>
    expect(parseLinearIssueLink(url)).toBeNull(),
  );
  test("sends a read-only GraphQL query with variables and raw personal-key authorization", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => json({ data: { issue: issue() } }));
    const context = await fetchLinearContext({ apiKey: "fake-linear-secret", link, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.linear.app/graphql");
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    expect(new Headers(init?.headers).get("authorization")).toBe("fake-linear-secret");
    expect(JSON.parse(String(init?.body))).toEqual({
      query: LINEAR_CONTEXT_QUERY,
      variables: { id: "ENG-123" },
    });
    expect(LINEAR_CONTEXT_QUERY).not.toContain("mutation");
    expect(context).toMatchObject({
      messageCount: 2,
      truncated: false,
      title: "Linear ENG-123: Fix the login",
    });
    expect(context.markdown).toContain("Reproduce the bug");
    expect(context.markdown).toContain("Observed on mobile");
    expect(JSON.stringify(context)).not.toContain("fake-linear-secret");
  });
  test.each([
    [200, "RATELIMITED", "rate_limited"],
    [400, "RATELIMITED", "rate_limited"],
    [200, "AUTHENTICATION_ERROR", "unauthorized"],
    [200, "FORBIDDEN", "forbidden"],
    [200, "ENTITY_NOT_FOUND", "not_found"],
    [200, "UNKNOWN", "invalid_response"],
  ])("rejects partial GraphQL data at HTTP %s / %s", async (status, code, expected) => {
    const fetchImpl: typeof fetch = async () =>
      json(
        {
          data: { issue: issue() },
          errors: [{ message: "fake-linear-secret", extensions: { code } }],
        },
        Number(status),
      );
    await expect(
      fetchLinearContext({ apiKey: "fake-linear-secret", link, fetchImpl }),
    ).rejects.toMatchObject({ code: expected });
    await expect(
      fetchLinearContext({ apiKey: "fake-linear-secret", link, fetchImpl }),
    ).rejects.not.toThrow("fake-linear-secret");
  });
  test.each([
    ["Entity not found: Issue", "not_found"],
    ["Argument Validation Error", "invalid_response"],
  ])("maps INPUT_ERROR '%s' to %s", async (message, expected) => {
    const fetchImpl: typeof fetch = async () =>
      json({ data: null, errors: [{ message, extensions: { code: "INPUT_ERROR" } }] });
    await expect(
      fetchLinearContext({ apiKey: "fake-linear-secret", link, fetchImpl }),
    ).rejects.toMatchObject({ code: expected });
  });
  test("does not return an issue from another workspace with a colliding identifier", async () => {
    const other = { ...issue(), url: "https://linear.app/other/issue/ENG-123" };
    await expect(
      fetchLinearContext({
        apiKey: "fake",
        link,
        fetchImpl: async () => json({ data: { issue: other } }),
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
  test.each([{}, { data: {} }, { data: { issue: { ...issue(), comments: {} } } }])(
    "refuses malformed responses",
    async (payload) => {
      await expect(
        fetchLinearContext({ apiKey: "fake", link, fetchImpl: async () => json(payload) }),
      ).rejects.toMatchObject({ code: "invalid_response" });
    },
  );
  test("reports missing issues", async () => {
    await expect(
      fetchLinearContext({
        apiKey: "fake",
        link,
        fetchImpl: async () => json({ data: { issue: null } }),
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });
  test("never treats HTTP 400 with a success-shaped body as success", async () => {
    await expect(
      fetchLinearContext({
        apiKey: "fake",
        link,
        fetchImpl: async () => json({ data: { issue: issue() } }, 400),
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
  test("reports pagination and text truncation and keeps output bounded", async () => {
    const data = issue();
    data.description = "x".repeat(20_000);
    data.comments.pageInfo.hasNextPage = true;
    const context = await fetchLinearContext({
      apiKey: "fake",
      link,
      fetchImpl: async () => json({ data: { issue: data } }),
    });
    expect(context.truncated).toBe(true);
    expect(context.markdown.length).toBeLessThanOrEqual(40_000);
    expect(context.markdown).not.toContain("x".repeat(4_001));
    expect(context.markdown).toContain("Observed on mobile");
  });
});
