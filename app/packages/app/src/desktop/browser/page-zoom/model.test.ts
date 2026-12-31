import { describe, expect, it } from "vitest";
import { nextPageZoom, pageZoomKey, persistablePageZooms } from "./model";

describe("page zoom", () => {
  it("steps through the browser zoom levels and stops at both ends", () => {
    expect(nextPageZoom(100, "zoom-in")).toBe(110);
    expect(nextPageZoom(100, "zoom-out")).toBe(90);
    expect(nextPageZoom(500, "zoom-in")).toBe(500);
    expect(nextPageZoom(25, "zoom-out")).toBe(25);
    expect(nextPageZoom(175, "zoom-reset")).toBe(100);
  });

  it("remembers one zoom per site and profile, and keeps private sessions off disk", () => {
    const work = pageZoomKey({ url: "https://example.test/a", profileId: "work" })!;
    expect(pageZoomKey({ url: "https://example.test/b", profileId: "work" })).toBe(work);
    expect(pageZoomKey({ url: "https://example.test/a" })).not.toBe(work);
    expect(pageZoomKey({ url: "about:blank" })).toBeNull();
    const secret = pageZoomKey({ url: "https://example.test", profilePartition: "p1" })!;
    expect(persistablePageZooms({ [work]: 125, [secret]: 150 })).toEqual({ [work]: 125 });
  });
});
