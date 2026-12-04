import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, test } from "vitest";
import { DesktopInputNotice } from "./desktop-input-notice-banner";

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  // React Native Web's view/text primitives do not need a native runtime here.
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.render(null));
});

test("the administrator prompt banner is visible and explains the pause", async () => {
  await act(async () => root.render(<DesktopInputNotice notice="secure-desktop" />));
  const banner = container.querySelector('[data-testid="desktop-input-notice"]');
  expect(banner).not.toBeNull();
  expect(banner?.textContent).toContain("administrator prompt");
  expect(banner?.textContent).toContain("input is paused");
});

test("the elevated-window banner names the window, not a connection failure", async () => {
  await act(async () => root.render(<DesktopInputNotice notice="administrator-window" />));
  const banner = container.querySelector('[data-testid="desktop-input-notice"]');
  expect(banner?.textContent).toContain("running as administrator");
});

test("no notice draws nothing", async () => {
  await act(async () => root.render(<DesktopInputNotice notice={null} />));
  expect(container.querySelector('[data-testid="desktop-input-notice"]')).toBeNull();
});
