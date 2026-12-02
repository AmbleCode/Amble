import { describe, expect, test, vi } from "vitest";
import { fetchGitHubContext } from "./context-client.js";
import { parseGitHubContextLink } from "./context-links.js";

const link = { owner: "acme", repo: "repo", kind: "issues" as const, number: 7 };
const subject = {
  number: 7,
  title: "Fix it",
  body: "Problem description",
  html_url: "https://github.com/acme/repo/issues/7",
  created_at: "2026-10-01T10:00:00Z",
  user: { login: "Ada" },
};
const comment = { id: 10, body: "A comment", created_at: "2026-10-01T11:00:00Z", user: null };
const json = (body: unknown, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const mockRead = (...bodies: unknown[]) => vi.fn<typeof fetch>(async () => json(bodies.shift()));

describe("GitHub context", () => {
  test.each([
    "https://github.com/acme/repo/issues/7#issuecomment-10",
    "https://github.com/acme/repo/pull/7#discussion_r10",
  ])("parses canonical links: %s", (url) =>
    expect(parseGitHubContextLink(url)).toMatchObject({ owner: "acme", repo: "repo", number: 7 }),
  );
  test.each([
    "http://github.com/acme/repo/issues/7",
    "https://github.com.evil.test/acme/repo/issues/7",
    "https://token@github.com/acme/repo/issues/7",
    "https://github.com:8443/acme/repo/issues/7",
    "https://github.com/acme/repo/pull/7/files",
    "https://github.com/acme/repo/issues/9007199254740992",
    "https://github.com/acme/repo/discussions/7",
    "https://github.com/acme%2frepo/repo/issues/7",
  ])("refuses unsupported or ambiguous links: %s", (url) =>
    expect(parseGitHubContextLink(url)).toBeNull(),
  );
  test("reads issue description and comments with documented authorization and version", async () => {
    const fetchImpl = mockRead(subject, [comment]);
    const result = await fetchGitHubContext({ token: "fake-secret", link, fetchImpl });
    expect(result).toMatchObject({ messageCount: 2, truncated: false });
    expect(result.markdown).toContain("Problem description");
    expect(result.markdown).toContain("A comment");
    expect(JSON.stringify(result)).not.toContain("fake-secret");
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      "https://api.github.com/repos/acme/repo/issues/7",
      "https://api.github.com/repos/acme/repo/issues/7/comments?per_page=50",
    ]);
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({
      method: "GET",
      redirect: "error",
      headers: {
        authorization: "Bearer fake-secret",
        accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Amble-context-reader",
      },
    });
  });
  test("includes submitted PR reviews and inline comments, excluding private pending reviews", async () => {
    const fetchImpl = mockRead(
      { ...subject, html_url: "https://github.com/acme/repo/pull/7" },
      [comment],
      [
        {
          id: 20,
          body: "Please revise",
          submitted_at: "2026-10-01T12:00:00Z",
          state: "CHANGES_REQUESTED",
          user: { login: "Grace" },
        },
        { id: 21, body: "Private draft", state: "PENDING", user: null },
      ],
      [{ ...comment, id: 30, body: "Check this line", path: "src/main.ts", line: 42 }],
    );
    const result = await fetchGitHubContext({
      token: "fake",
      link: { ...link, kind: "pull" },
      fetchImpl,
    });
    expect(result).toMatchObject({ messageCount: 4, truncated: false });
    expect(result.markdown).toContain("Review: CHANGES_REQUESTED");
    expect(result.markdown).toContain("File: src/main.ts:42");
    expect(result.markdown).not.toContain("Private draft");
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      "https://api.github.com/repos/acme/repo/pulls/7",
      "https://api.github.com/repos/acme/repo/issues/7/comments?per_page=17",
      "https://api.github.com/repos/acme/repo/pulls/7/reviews?per_page=17",
      "https://api.github.com/repos/acme/repo/pulls/7/comments?per_page=17&sort=created&direction=asc",
    ]);
  });
  test.each([null, undefined])(
    "reads older or outdated inline comments without a line (%s)",
    async (line) => {
      const fetchImpl = mockRead(
        { ...subject, html_url: "https://github.com/acme/repo/pull/7" },
        [],
        [],
        [{ ...comment, path: "src/main.ts", line }],
      );
      const result = await fetchGitHubContext({
        token: "fake",
        link: { ...link, kind: "pull" },
        fetchImpl,
      });
      expect(result.markdown).toContain("outdated or file-level comment");
      expect(result.messageCount).toBe(2);
    },
  );
  test("marks pagination and clipping while keeping the description", async () => {
    const fetchImpl = mockRead(
      { ...subject, body: "x".repeat(5000) },
      Array.from({ length: 50 }, (_, id) => ({ ...comment, id, body: "y".repeat(4000) })),
    );
    const result = await fetchGitHubContext({ token: "fake", link, fetchImpl });
    expect(result.truncated).toBe(true);
    expect(result.markdown.length).toBeLessThanOrEqual(40000);
    expect(result.markdown).toContain("x".repeat(4000));
  });
  test("refuses mismatched repository context before fetching comments", async () => {
    const fetchImpl = mockRead({ ...subject, html_url: "https://github.com/other/repo/issues/7" });
    await expect(fetchGitHubContext({ token: "fake", link, fetchImpl })).rejects.toMatchObject({
      code: "not_found",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
  test.each([
    [401, {}, "unauthorized"],
    [403, {}, "forbidden"],
    [404, {}, "not_found"],
    [429, {}, "rate_limited"],
    [403, { "x-ratelimit-remaining": "0" }, "rate_limited"],
    [403, { "retry-after": "60" }, "rate_limited"],
  ] as const)("classifies HTTP %s without leaking the response", async (status, headers, code) => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      json({ message: "fake-secret" }, status, headers),
    );
    await expect(
      fetchGitHubContext({ token: "fake-secret", link, fetchImpl }),
    ).rejects.toMatchObject({ code, message: expect.not.stringContaining("fake-secret") });
  });
  test("rejects malformed or partially failed PR responses", async () => {
    const fetchImpl = mockRead(
      { ...subject, html_url: "https://github.com/acme/repo/pull/7" },
      [comment],
      { error: "broken" },
    );
    await expect(
      fetchGitHubContext({ token: "fake", link: { ...link, kind: "pull" }, fetchImpl }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
  test("honors cancellation without starting another request", async () => {
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));
    const fetchImpl = mockRead(subject);
    await expect(
      fetchGitHubContext({ token: "fake", link, fetchImpl, signal: controller.signal }),
    ).rejects.toThrow("cancelled");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
