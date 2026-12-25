import { describe, expect, it } from "vitest";
import { PreviewNavigationPathSchema, resolvePreviewNavigationUrl } from "./preview-navigation.js";
import { RenderedPreviewRequestSchema } from "./rendered-preview.js";

describe("preview page navigation", () => {
  it("preserves the page, query and fragment under the admitted origin", () => {
    expect(
      resolvePreviewNavigationUrl("http://private.localhost:4400", "/docs/a%20b.html?q=1#setup"),
    ).toBe("http://private.localhost:4400/docs/a%20b.html?q=1#setup");
  });
  it.each([
    "https://example.com",
    "//example.com",
    "/\\example.com",
    "/\n/example.com",
    "docs/index.html",
    "/" + "a".repeat(4096),
  ])("denies a path that could escape or exceed its bound: %j", (path) => {
    expect(PreviewNavigationPathSchema.safeParse(path).success).toBe(false);
    expect(() => resolvePreviewNavigationUrl("http://localhost:3000", path)).toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
  });
  it("accepts old root requests and the new optional path without admitting an arbitrary URL", () => {
    const request = {
      type: "amble.preview.render.open",
      credential: "credential",
      token: "token",
      width: 800,
      height: 600,
    };
    expect(RenderedPreviewRequestSchema.safeParse(request).success).toBe(true);
    expect(
      RenderedPreviewRequestSchema.safeParse({ ...request, initialPath: "/docs?q=1#top" }).success,
    ).toBe(true);
    expect(
      RenderedPreviewRequestSchema.safeParse({ ...request, initialPath: "//localhost:9000/admin" })
        .success,
    ).toBe(false);
    expect(
      RenderedPreviewRequestSchema.safeParse({ ...request, url: "http://localhost:9000" }).success,
    ).toBe(false);
  });
});
