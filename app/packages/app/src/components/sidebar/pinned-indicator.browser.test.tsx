import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SidebarPinnedIndicator } from "./pinned-indicator";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => (key === "sidebar.pinned.title" ? "Pinned" : key),
  }),
}));

const container = document.createElement("div");
container.style.cssText = "padding:16px; background:#fafafa;";
document.body.append(container);
const root = createRoot(container);

afterEach(() => flushSync(() => root.render(null)));
afterAll(() => {
  root.unmount();
  container.remove();
});

test("the pinned indicator is a labeled, non-interactive glyph", () => {
  flushSync(() => root.render(<SidebarPinnedIndicator testID="pinned-probe" />));
  expect(page.getByTestId("pinned-probe").elements()).toHaveLength(1);
  expect(page.getByLabelText("Pinned").elements()).toHaveLength(1);
  const element = page.getByTestId("pinned-probe").element();
  expect(element.getAttribute("role")).toBe("img");
  expect(getComputedStyle(element).pointerEvents).toBe("none");
});

test("the pinned indicator can be omitted entirely", () => {
  flushSync(() => root.render(<SidebarPinnedIndicator testID="pinned-probe" />));
  flushSync(() => root.render(null));
  expect(page.getByTestId("pinned-probe").elements()).toHaveLength(0);
});
