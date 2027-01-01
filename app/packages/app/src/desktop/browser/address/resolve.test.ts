import { describe, expect, it } from "vitest";
import { matchRecentPages, recentPageUrl, withTitle, withVisit } from "./recents";
import { resolveTypedAddress } from "./resolve";

const open = (value: string) => resolveTypedAddress(value, "duckduckgo")?.url ?? null;

describe("typed addresses", () => {
  it("opens addresses and searches for everything else", () => {
    expect(open("example.com/docs")).toBe("https://example.com/docs");
    expect(open("localhost:3000")).toBe("http://localhost:3000");
    expect(open("192.168.1.4")).toBe("http://192.168.1.4");
    expect(open("https://example.com")).toBe("https://example.com");
    expect(open("how to zoom")).toBe("https://duckduckgo.com/?q=how%20to%20zoom");
    expect(open("package.json")).toBe("https://duckduckgo.com/?q=package.json");
    expect(open("me@example.com")).toBe("https://duckduckgo.com/?q=me%40example.com");
    expect(open("javascript:alert(1)")).toBeNull();
    expect(resolveTypedAddress("cats", "bing")?.url).toBe("https://www.bing.com/search?q=cats");
    expect(resolveTypedAddress("devbox", "duckduckgo", () => "http://devbox")?.url).toBe(
      "http://devbox",
    );
  });
});

describe("visited pages", () => {
  it("keeps no passwords, tokens or sign-in returns", () => {
    expect(recentPageUrl("https://u:p@example.com/a?token=abc#top")).toBe("https://example.com/a");
    expect(recentPageUrl("https://example.com/oauth/callback?code=1")).toBeNull();
    expect(recentPageUrl("file:///etc/hosts")).toBeNull();
  });

  it("matches every typed word against title and address", () => {
    const pages = withTitle(
      withVisit([], "https://example.com/guide", 1),
      "https://example.com/guide",
      "Zoom guide",
    );
    expect(matchRecentPages(pages, "zoom example", 6, 2)).toHaveLength(1);
    expect(matchRecentPages(pages, "zoom other", 6, 2)).toHaveLength(0);
  });
});
