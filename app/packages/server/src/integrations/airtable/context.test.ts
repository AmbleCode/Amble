import { describe, expect, test } from "vitest";
import { ContextReadError } from "../context-reader/index.js";
import { fetchAirtableContext } from "./client.js";
import { parseAirtableRecordLink } from "./links.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const BASE = "appABCDEFGHIJKLMNOP";
const TABLE = "tblABCDEFGHIJKLMNOP";
const RECORD = "recABCDEFGHIJKLMNOP";
const RECORD_URL = `https://airtable.com/${BASE}/${TABLE}/${RECORD}`;

describe("parseAirtableRecordLink", () => {
  test.each([
    [RECORD_URL, BASE, TABLE, RECORD],
    [`https://airtable.com/${BASE}/${TABLE}/viwABCDEFGHIJKLMNOP/${RECORD}`, BASE, TABLE, RECORD],
    [`https://www.airtable.com/${BASE}/${TABLE}/${RECORD}?blocks=hidden`, BASE, TABLE, RECORD],
  ])("accepts %s", (url, baseId, tableId, recordId) => {
    expect(parseAirtableRecordLink(url)).toEqual({ baseId, tableId, recordId });
  });

  test.each([
    `http://airtable.com/${BASE}/${TABLE}/${RECORD}`,
    `https://airtable.com/${BASE}/${TABLE}/viwABCDEFGHIJKLMNOP`,
    `https://airtable.com/${BASE}`,
    `https://airtable.example.com/${BASE}/${TABLE}/${RECORD}`,
    `https://airtable.com/abc/${TABLE}/${RECORD}`,
    `https://airtable.com/${BASE}/xyz/${RECORD}`,
  ])("refuses %s", (url) => {
    expect(parseAirtableRecordLink(url)).toBeNull();
  });
});

describe("fetchAirtableContext", () => {
  test("formats record fields and comments", async () => {
    const urls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      urls.push(input.toString());
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fake-token");
      if (urls.length === 1)
        return json({
          id: RECORD,
          createdTime: "2026-10-01T10:00:00.000Z",
          fields: { Name: "Ship the release", Status: "Blocked", Tags: ["release", "review"] },
        });
      return json({
        comments: [
          {
            id: "com1",
            text: "Review is done.",
            createdTime: "2026-10-02T10:00:00.000Z",
            author: { name: "Grace" },
          },
        ],
      });
    };
    const context = await fetchAirtableContext({
      token: "fake-token",
      link: parseAirtableRecordLink(RECORD_URL)!,
      fetchImpl,
    });
    expect(context.title).toBe("Airtable: Ship the release");
    expect(context.markdown).toContain("Status: Blocked");
    expect(context.markdown).toContain('["release","review"]');
    expect(context.markdown).toContain("Review is done.");
    expect(context.messageCount).toBe(2);
    expect(urls[0]).toBe(`https://api.airtable.com/v0/${BASE}/${TABLE}/${RECORD}`);
    expect(urls[1]).toBe(`https://api.airtable.com/v0/${BASE}/${TABLE}/${RECORD}/comments`);
  });

  test("maps provider denials", async () => {
    await expect(
      fetchAirtableContext({
        token: "t",
        link: parseAirtableRecordLink(RECORD_URL)!,
        fetchImpl: async () => json({ error: "NOT_FOUND" }, 404),
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      fetchAirtableContext({
        token: "t",
        link: parseAirtableRecordLink(RECORD_URL)!,
        fetchImpl: async () => json({ error: "UNAUTHORIZED" }, 401),
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
  });

  test("rejects a response for a different record", async () => {
    const fetchImpl: typeof fetch = async () =>
      json({ id: "recZZZZZZZZZZZZZZ", createdTime: "2026-10-01T10:00:00.000Z", fields: {} });
    await expect(
      fetchAirtableContext({ token: "t", link: parseAirtableRecordLink(RECORD_URL)!, fetchImpl }),
    ).rejects.toBeInstanceOf(ContextReadError);
    await expect(
      fetchAirtableContext({ token: "t", link: parseAirtableRecordLink(RECORD_URL)!, fetchImpl }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});
