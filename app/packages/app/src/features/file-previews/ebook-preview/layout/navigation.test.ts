import { describe, expect, it } from "vitest";
import { allowLayoutNavigation, fitScale, FRAME_SANDBOX } from "./navigation";

describe("allowLayoutNavigation", () => {
  it("allows only the frame's own blank document and fragments inside it", () => {
    for (const url of [
      "about:blank",
      "about:srcdoc",
      "",
      "#note-1",
      "about:blank#c2",
      "about:srcdoc#a.b:c",
    ])
      expect(allowLayoutNavigation(url), url).toBe(true);
  });

  it("refuses every other target", () => {
    for (const url of [
      "https://example.test/",
      "http://example.test/",
      "file:///etc/passwd",
      "data:text/html,<script>1</script>",
      "blob:https://x/1",
      "javascript:alert(1)",
      "intent://x#Intent;end",
      "mailto:a@b.test",
      "tel:123",
      "chapter2.xhtml",
      "../outside.xhtml",
      "//evil.test/",
      "about:blank?x=1",
      "about:blank#<script>",
      "about:config",
      "about:blank ",
      "#frag<script>",
    ])
      expect(allowLayoutNavigation(url), url).toBe(false);
  });

  it("requests an opaque, fully sandboxed frame", () => {
    expect(FRAME_SANDBOX).toBe("");
  });
});

describe("fitScale", () => {
  it("scales a fixed page down to the pane and never up", () => {
    expect(fitScale(300, 600)).toBe(0.5);
    expect(fitScale(1200, 600)).toBe(1);
  });

  it("falls back to full size for unknown widths and floors the scale", () => {
    expect(fitScale(0, 600)).toBe(1);
    expect(fitScale(Number.NaN, 600)).toBe(1);
    expect(fitScale(10, 4000)).toBe(0.1);
  });
});
