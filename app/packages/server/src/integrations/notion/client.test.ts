import { describe, expect, test, vi } from "vitest";
import { fetchNotionContext } from "./client.js";
import { parseNotionPageLink } from "./links.js";

const pageId = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
const page = {
  object: "page",
  id: pageId,
  properties: { Name: { type: "title", title: [{ plain_text: "Project brief" }] } },
};
const content = {
  object: "page_markdown",
  id: pageId,
  markdown: "## Requirements\nBuild a useful app.",
  truncated: false,
  unknown_block_ids: [],
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const mockRead = (...bodies: unknown[]) => vi.fn<typeof fetch>(async () => json(bodies.shift()));

describe("Notion context", () => {
  test.each([
    `https://www.notion.so/Project-brief-${pageId.replace(/-/gu, "")}?source=copy_link#block`,
    `https://notion.so/workspace/${pageId}`,
    `https://acme.notion.site/Brief-${pageId}`,
  ])("extracts the page UUID from %s", (url) =>
    expect(parseNotionPageLink(url)).toEqual({ pageId }),
  );
  test.each([
    `https://notion.so.evil.test/${pageId}`,
    `https://fake@notion.so/${pageId}`,
    `http://notion.so/${pageId}`,
    `https://notion.so:8443/${pageId}`,
    `https://notion.site.evil.test/${pageId}`,
    `https://acme.notion.site/${pageId}?p=${pageId}`,
    "https://notion.so/a-slug-without-an-id",
    `https://custom.example/${pageId}`,
  ])("refuses unsupported links: %s", (url) => expect(parseNotionPageLink(url)).toBeNull());
  test("reads the title and documented markdown endpoint with the required version", async () => {
    const fetchImpl = mockRead(page, content);
    const result = await fetchNotionContext({ token: "fake-secret", link: { pageId }, fetchImpl });
    expect(result).toMatchObject({
      title: "Notion: Project brief",
      messageCount: 1,
      truncated: false,
    });
    expect(result.markdown).toContain(content.markdown);
    expect(JSON.stringify(result)).not.toContain("fake-secret");
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      `https://api.notion.com/v1/pages/${pageId}`,
      `https://api.notion.com/v1/pages/${pageId}/markdown`,
    ]);
    for (const [, init] of fetchImpl.mock.calls)
      expect(init).toMatchObject({
        method: "GET",
        redirect: "error",
        headers: { authorization: "Bearer fake-secret", "Notion-Version": "2026-03-11" },
      });
  });
  test.each([
    { truncated: true },
    { unknown_block_ids: [pageId] },
    { markdown: '<unknown url="https://example.test"/>' },
    { markdown: "x".repeat(41000) },
  ])("reports incomplete and clipped content", async (overrides) => {
    const fetchImpl = mockRead(page, { ...content, ...overrides });
    const result = await fetchNotionContext({ token: "fake", link: { pageId }, fetchImpl });
    expect(result.truncated).toBe(true);
    expect(result.markdown.length).toBeLessThanOrEqual(40000);
    expect(result.markdown).toContain("incomplete or truncated");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  test.each(["metadata", "markdown"])("rejects a different page ID in %s", async (stage) => {
    const wrongId = "b1b2c3d4-e5f6-7890-abcd-ef1234567890";
    const fetchImpl = mockRead(stage === "metadata" ? { ...page, id: wrongId } : page, {
      ...content,
      id: wrongId,
    });
    await expect(
      fetchNotionContext({ token: "fake", link: { pageId }, fetchImpl }),
    ).rejects.toMatchObject({ code: stage === "metadata" ? "not_found" : "invalid_response" });
  });
  test.each([
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "not_found"],
    [429, "rate_limited"],
  ] as const)("diagnoses HTTP %s", async (status, code) => {
    const fetchImpl = vi.fn<typeof fetch>(async () => json({ message: "fake-secret" }, status));
    await expect(
      fetchNotionContext({ token: "fake-secret", link: { pageId }, fetchImpl }),
    ).rejects.toMatchObject({ code, message: expect.not.stringContaining("fake-secret") });
  });
  test("fails malformed markdown rather than returning an empty page", async () => {
    const fetchImpl = mockRead(page, { object: "page_markdown", id: pageId });
    await expect(
      fetchNotionContext({ token: "fake", link: { pageId }, fetchImpl }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});
