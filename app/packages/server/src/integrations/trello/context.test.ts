import { describe, expect, test } from "vitest";
import { ContextReadError } from "../context-reader/index.js";
import { fetchTrelloContext } from "./client.js";
import { parseTrelloCardLink, trelloAuthorization } from "./links.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const CARD_URL = "https://trello.com/c/a1b2c3d4";
const KEY = "0123456789abcdef0123456789abcdef";
const TOKEN = "abcdef1234567890abcdef1234567890";

describe("parseTrelloCardLink", () => {
  test.each([
    [CARD_URL, "a1b2c3d4"],
    ["https://trello.com/c/a1b2c3d4/56/ship-the-release", "a1b2c3d4"],
    ["https://www.trello.com/c/a1b2c3d4", "a1b2c3d4"],
  ])("accepts %s", (url, shortLink) => {
    expect(parseTrelloCardLink(url)).toEqual({ shortLink });
  });

  test.each([
    "http://trello.com/c/a1b2c3d4",
    "https://trello.com/b/board123/board-name",
    "https://trello.example.com/c/a1b2c3d4",
    "https://trello.com/c/",
  ])("refuses %s", (url) => {
    expect(parseTrelloCardLink(url)).toBeNull();
  });

  test("builds the OAuth header only from a key:token pair", () => {
    expect(trelloAuthorization(`${KEY}:${TOKEN}`)).toBe(
      `OAuth oauth_consumer_key="${KEY}", oauth_token="${TOKEN}"`,
    );
    expect(trelloAuthorization(TOKEN)).toBeUndefined();
    expect(trelloAuthorization(`nothex:${TOKEN}`)).toBeUndefined();
    expect(trelloAuthorization(`${KEY}:`)).toBeUndefined();
  });
});

describe("fetchTrelloContext", () => {
  test("formats the card description and comments", async () => {
    const urls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      urls.push(input.toString());
      expect(new Headers(init?.headers).get("authorization")).toContain("oauth_consumer_key=");
      if (urls.length === 1)
        return json({
          id: "card",
          name: "Ship the release",
          desc: "Blocked on review.",
          shortUrl: CARD_URL,
          closed: false,
          dateLastActivity: "2026-10-03T10:00:00.000Z",
        });
      return json([
        {
          id: "a1",
          date: "2026-10-02T10:00:00.000Z",
          data: { text: "Review is done." },
          memberCreator: { fullName: "Grace" },
        },
      ]);
    };
    const context = await fetchTrelloContext({
      token: `${KEY}:${TOKEN}`,
      link: parseTrelloCardLink(CARD_URL)!,
      fetchImpl,
    });
    expect(context.title).toBe("Trello: Ship the release");
    expect(context.markdown).toContain("Blocked on review.");
    expect(context.markdown).toContain("Review is done.");
    expect(context.messageCount).toBe(2);
    expect(urls[0]).toContain("https://api.trello.com/1/cards/a1b2c3d4?fields=");
    expect(urls[1]).toContain("/actions?filter=commentCard&limit=50");
  });

  test("refuses a credential without the API key", async () => {
    await expect(
      fetchTrelloContext({
        token: TOKEN,
        link: parseTrelloCardLink(CARD_URL)!,
        fetchImpl: async () => json({}),
      }),
    ).rejects.toBeInstanceOf(ContextReadError);
    await expect(
      fetchTrelloContext({
        token: TOKEN,
        link: parseTrelloCardLink(CARD_URL)!,
        fetchImpl: async () => json({}),
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
  });

  test("refuses a response for a different card", async () => {
    const fetchImpl: typeof fetch = async () =>
      json({
        id: "card",
        name: "Other",
        desc: "",
        shortUrl: "https://trello.com/c/zzzz9999",
        closed: false,
        dateLastActivity: "2026-10-03T10:00:00.000Z",
      });
    await expect(
      fetchTrelloContext({
        token: `${KEY}:${TOKEN}`,
        link: parseTrelloCardLink(CARD_URL)!,
        fetchImpl,
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  test("maps a rejected credential", async () => {
    await expect(
      fetchTrelloContext({
        token: `${KEY}:${TOKEN}`,
        link: parseTrelloCardLink(CARD_URL)!,
        fetchImpl: async () => json({ message: "invalid token" }, 401),
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
  });
});
