import { describe, expect, it } from "vitest";
import { buildBrowserAskMenuItems, type BrowserAsk, type BrowserAskClick } from "./index.js";

const nothing: BrowserAskClick = { selectionText: "", linkURL: "", mediaType: "none", srcURL: "" };
const page = { browserId: "b1", url: "https://example.com/", title: "Example" };

function ask(click: Partial<BrowserAskClick>): { label: unknown; sent: BrowserAsk } {
  let sent: BrowserAsk | undefined;
  const [item] = buildBrowserAskMenuItems({
    click: { ...nothing, ...click },
    page,
    send: (value) => {
      sent = value;
    },
  });
  item.click?.(undefined as never, undefined as never, undefined as never);
  return { label: item.label, sent: sent! };
}

describe("the right-click question", () => {
  it("asks about the selection before the picture or link", () => {
    expect(ask({ selectionText: " words ", linkURL: "https://a.test/" })).toEqual({
      label: "Ask About This",
      sent: { ...page, selection: "words" },
    });
  });

  it("asks about a picture, then a link, then the page", () => {
    expect(
      ask({ mediaType: "image", srcURL: "https://a.test/p.png", linkURL: "https://a.test/" }).sent,
    ).toEqual({ ...page, image: "https://a.test/p.png" });
    expect(ask({ linkURL: "https://a.test/" }).label).toBe("Ask About This Link");
    expect(ask({ mediaType: "image", srcURL: "data:image/png;base64,AA" }).label).toBe(
      "Ask About This Page",
    );
  });
});
