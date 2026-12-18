import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Text, View } from "react-native";
import { cdp, page } from "vitest/browser";
import { afterAll, expect, test } from "vitest";
import { AssistantSelectionCopySurface } from "./surface.web";
import { createAssistantSelectionClipboardContent } from "./content.web";

const host = document.createElement("div");
host.style.cssText = "width: 500px; padding: 24px;";
document.body.append(host);
const root = createRoot(host);

afterAll(() => {
  root.unmount();
  host.remove();
});

function pointFor(text: string, edge: "start" | "end") {
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const offset = node.textContent?.indexOf(text) ?? -1;
    if (offset < 0) continue;
    const range = document.createRange();
    range.setStart(node, offset);
    range.setEnd(node, offset + text.length);
    const rect = range.getBoundingClientRect();
    return { x: edge === "start" ? rect.left + 2 : rect.right - 2, y: rect.top + rect.height / 2 };
  }
  throw new Error(`Missing text ${text}`);
}

async function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
  const client = cdp();
  await client.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from.x, y: from.y });
  await client.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: from.x,
    y: from.y,
    button: "left",
    clickCount: 1,
  });
  for (let step = 1; step <= 12; step += 1) {
    await client.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: from.x + ((to.x - from.x) * step) / 12,
      y: from.y + ((to.y - from.y) * step) / 12,
      button: "left",
      buttons: 1,
    });
  }
  await client.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: to.x,
    y: to.y,
    button: "left",
    clickCount: 1,
  });
}

test.each([900, 390])(
  "mouse selection and rich copy cross assistant rows at %ipx",
  async (width) => {
    await page.viewport(width, 600);
    host.style.width = `${Math.min(width - 48, 500)}px`;
    window.getSelection()?.removeAllRanges();
    flushSync(() =>
      root.render(
        <AssistantSelectionCopySurface>
          <div style={{ userSelect: "text" }}>
            {[
              "First paragraph starts here.",
              "Second paragraph continues here.",
              "Third paragraph ends here.",
            ].map((text) => (
              <View
                key={text}
                testID="assistant-message"
                style={{ flexDirection: "row", marginBottom: 12 }}
              >
                <Text style={{ userSelect: "text" }} dataSet={{ paseoMarkdownTag: "p" }}>
                  {text}
                </Text>
              </View>
            ))}
          </div>
        </AssistantSelectionCopySurface>,
      ),
    );
    await drag(pointFor("First paragraph", "start"), pointFor("Third paragraph", "end"));
    const selection = window.getSelection()?.toString() ?? "";
    expect(selection).toContain("First paragraph");
    expect(selection).toContain("Second paragraph continues here.");
    expect(selection).toContain("Third paragraph");
    const content = createAssistantSelectionClipboardContent(window.getSelection());
    expect(content?.plainText).toContain("Second paragraph continues here.");
    expect(content?.plainText).toContain("Third paragraph");
  },
);

test("copies an SVG-only formula when the copy event is aimed outside the surface", () => {
  window.getSelection()?.removeAllRanges();
  const source = "$$\nx^2\n$$";
  flushSync(() =>
    root.render(
      <AssistantSelectionCopySurface>
        <div data-testid="assistant-message">
          <div data-paseo-markdown-math-source={source}>
            <svg width="100" height="50">
              <path d="M0 0L90 40Z" />
            </svg>
          </div>
        </div>
      </AssistantSelectionCopySurface>,
    ),
  );
  const range = document.createRange();
  range.selectNodeContents(host.querySelector("[data-paseo-markdown-math-source]")!);
  window.getSelection()!.addRange(range);
  const clipboardData = new DataTransfer();
  document.body.dispatchEvent(
    new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData }),
  );
  expect(clipboardData.getData("text/plain")).toBe(source);
});
