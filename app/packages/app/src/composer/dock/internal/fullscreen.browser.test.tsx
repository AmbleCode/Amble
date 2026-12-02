import React, { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { View } from "react-native";
import { expect, test } from "vitest";
import { page } from "vitest/browser";
import { useFullscreenSlotFrame } from "./fullscreen";

const SURFACE_SIZE = { width: 390, height: 600 };
const VISIBLE_SURFACE = { width: 390, height: 600 } as const;
const HIDDEN_SURFACE = { ...VISIBLE_SURFACE, display: "none" } as const;

function RetainedFullscreenSurface({ hidden }: { hidden: boolean }) {
  const surface = useRef<View>(null);
  const frame = useFullscreenSlotFrame(true, surface, SURFACE_SIZE);
  return (
    <>
      <View ref={surface} style={hidden ? HIDDEN_SURFACE : VISIBLE_SURFACE}>
        <textarea defaultValue="retained fullscreen draft" />
      </View>
      <output data-testid="frame">{JSON.stringify(frame)}</output>
    </>
  );
}

test("a hidden retained fullscreen pane preserves its visible frame and the same editor on reveal", async () => {
  await page.viewport(800, 800);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<RetainedFullscreenSurface hidden={false} />));
    const editor = container.querySelector("textarea");
    if (!editor) throw new Error("Expected fullscreen editor");
    editor.focus();
    editor.setSelectionRange(3, 8);
    const frame = container.querySelector("output")?.textContent;
    expect(JSON.parse(frame ?? "null")).toMatchObject({ width: 390, height: 600 });
    await act(async () => {
      root.render(<RetainedFullscreenSurface hidden />);
    });
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(container.querySelector("output")?.textContent).toBe(frame);
    await act(async () => {
      root.render(<RetainedFullscreenSurface hidden={false} />);
    });
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(container.querySelector("textarea")).toBe(editor);
    expect(editor.value).toBe("retained fullscreen draft");
    expect([editor.selectionStart, editor.selectionEnd]).toEqual([3, 8]);
    expect(container.querySelector("output")?.textContent).toBe(frame);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
