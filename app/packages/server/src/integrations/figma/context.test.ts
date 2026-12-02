import { describe, expect, test } from "vitest";
import { ContextReadError } from "../context-reader/index.js";
import { fetchFigmaContext } from "./client.js";
import { figmaApiNodeId, parseFigmaFileLink } from "./links.js";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const FILE_URL = "https://www.figma.com/file/abcdefghij123456/Checkout";

describe("parseFigmaFileLink", () => {
  test.each([
    [FILE_URL, "abcdefghij123456", null],
    [
      "https://www.figma.com/design/abcdefghij123456/Checkout?node-id=12-34",
      "abcdefghij123456",
      "12-34",
    ],
    ["https://figma.com/board/abcdefghij123456/Board", "abcdefghij123456", null],
  ])("accepts %s", (url, fileKey, nodeId) => {
    expect(parseFigmaFileLink(url)).toEqual({ fileKey, nodeId });
  });

  test.each([
    "http://www.figma.com/file/abcdefghij123456/Checkout",
    "https://www.figma.com/proto/abcdefghij123456/Checkout",
    "https://figma.example.com/file/abcdefghij123456/Checkout",
    "https://www.figma.com/file/short/Checkout",
    "https://www.figma.com/file/abcdefghij123456/Checkout?node-id=abc",
  ])("refuses %s", (url) => {
    expect(parseFigmaFileLink(url)).toBeNull();
  });

  test("converts the link node format to the API form", () => {
    expect(figmaApiNodeId("12-34")).toBe("12:34");
  });
});

describe("fetchFigmaContext", () => {
  test("reads a file's page list at a bounded depth", async () => {
    const urls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      urls.push(input.toString());
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fake-token");
      return json({
        name: "Checkout",
        lastModified: "2026-10-01T10:00:00Z",
        document: {
          id: "0:0",
          name: "Document",
          children: [
            { id: "0:1", name: "Screens", type: "CANVAS" },
            { id: "0:2", name: "Components", type: "CANVAS" },
          ],
        },
      });
    };
    const context = await fetchFigmaContext({
      token: "fake-token",
      link: parseFigmaFileLink(FILE_URL)!,
      fetchImpl,
    });
    expect(context.title).toBe("Figma: Checkout");
    expect(context.markdown).toContain("[CANVAS] Screens");
    expect(context.markdown).toContain("[CANVAS] Components");
    expect(context.markdown).toContain("Page list");
    expect(context.truncated).toBe(false);
    expect(urls[0]).toBe("https://api.figma.com/v1/files/abcdefghij123456?depth=2");
  });

  test("reads a node outline when the link selects a layer", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      expect(input.toString()).toBe(
        "https://api.figma.com/v1/files/abcdefghij123456/nodes?ids=12%3A34",
      );
      return json({
        name: "Checkout",
        lastModified: "2026-10-01T10:00:00Z",
        nodes: {
          "12:34": {
            document: {
              id: "12:34",
              name: "Payment",
              type: "FRAME",
              children: [{ id: "12:35", name: "Card form", type: "FRAME" }],
            },
          },
        },
      });
    };
    const context = await fetchFigmaContext({
      token: "fake-token",
      link: parseFigmaFileLink(`${FILE_URL}?node-id=12-34`)!,
      fetchImpl,
    });
    expect(context.title).toBe("Figma: Payment");
    expect(context.markdown).toContain("- [FRAME] Payment");
    expect(context.markdown).toContain("  - [FRAME] Card form");
  });

  test("reports a missing layer and provider denials", async () => {
    await expect(
      fetchFigmaContext({
        token: "t",
        link: parseFigmaFileLink(`${FILE_URL}?node-id=12-34`)!,
        fetchImpl: async () => json({ name: "Checkout", lastModified: "x", nodes: {} }),
      }),
    ).rejects.toBeInstanceOf(ContextReadError);
    await expect(
      fetchFigmaContext({
        token: "t",
        link: parseFigmaFileLink(`${FILE_URL}?node-id=12-34`)!,
        fetchImpl: async () => json({ name: "Checkout", lastModified: "x", nodes: {} }),
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      fetchFigmaContext({
        token: "t",
        link: parseFigmaFileLink(FILE_URL)!,
        fetchImpl: async () => json({ status: 403, err: "Invalid token" }, 403),
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });
});
