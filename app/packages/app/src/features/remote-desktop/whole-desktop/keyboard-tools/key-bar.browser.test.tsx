import { act, createElement, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { DesktopKeyBar, type DesktopKeyBarProps } from "./index";
import type { KeyboardToolsAdmission } from "./types";

const themeState = vi.hoisted(() => ({ dark: true, scale: 1 }));
// The platform reports the user's text size as fontScale; the fixture drives it from the same value.
vi.mock("react-native", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native")>();
  return {
    ...original,
    useWindowDimensions: () => ({ ...original.useWindowDimensions(), fontScale: themeState.scale }),
  };
});
vi.mock("lucide-react-native", async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  const { Keyboard, KeyboardOff } =
    await vi.importActual<typeof import("lucide-react")>("lucide-react");
  return { ...original, Keyboard, KeyboardOff };
});
// The shipped components with the real light/dark tokens, through the browser's Unistyles seam.
// This is a component fixture, not installed native evidence.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = themeState.dark ? darkTheme : lightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * themeState.scale]),
      ),
    };
  };
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    StyleSheet: {
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      absoluteFill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
      create: (styles: unknown) =>
        typeof styles === "function"
          ? new Proxy({}, { get: (_target, key) => styles(current())[key] })
          : styles,
    },
    withUnistyles: (Component: ElementType) =>
      function Themed({
        uniProps,
        ...props
      }: { uniProps?: (theme: unknown) => object } & Record<string, unknown>) {
        return createElement(Component, { ...props, ...uniProps?.(current()) });
      },
  };
});

let container: HTMLDivElement;
let root: Root;
let admission: KeyboardToolsAdmission;
const send = vi.fn();
const openTools = vi.fn();
const toggleKeyboard = vi.fn();
const onKeySent = vi.fn();
const onError = vi.fn();

beforeEach(async () => {
  await i18n.changeLanguage("en");
  themeState.dark = true;
  themeState.scale = 1;
  for (const mock of [send, openTools, toggleKeyboard, onKeySent, onError]) mock.mockReset();
  admission = { generation: "session-a", connected: true, controlAllowed: true, ready: true };
  container = document.createElement("div");
  Object.assign(container.style, { width: "100%", boxSizing: "border-box" });
  document.body.style.margin = "0";
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  await page.viewport(1280, 844);
});

async function render(change: Partial<DesktopKeyBarProps> = {}) {
  const props: DesktopKeyBarProps = {
    admission,
    getAdmission: () => admission,
    sendKey: send,
    expanded: false,
    onOpenTools: openTools,
    onToggleKeyboard: toggleKeyboard,
    onKeySent,
    onError,
    ...change,
  };
  await act(async () => root.render(<DesktopKeyBar {...props} />));
}
const button = (name: string) => page.getByRole("button", { name, exact: true });
async function tap(name: string) {
  const node = button(name).element() as HTMLElement;
  await act(async () => node.click());
}
const sent = () => send.mock.calls.map(([event]) => `${event.key}:${event.down ? "down" : "up"}`);

describe("docked key bar", () => {
  test.each([
    ["dark", 320, 1, 3],
    ["light", 390, 1, 2],
    ["light-large-text", 390, 1.4, 3],
    ["dark-tablet", 820, 1, 1],
  ] as const)("%s at %i px fits without clipping in %i rows", async (name, width, scale, rows) => {
    themeState.dark = name.startsWith("dark");
    themeState.scale = scale;
    document.body.style.backgroundColor = themeState.dark ? "#111111" : "#ffffff";
    await page.viewport(width, 600);
    await render();
    const keys = page.getByTestId("desktop-key-bar-keys").element();
    const rowCount = () =>
      new Set(
        [...keys.querySelectorAll("button")].map((node) =>
          Math.round(node.getBoundingClientRect().top),
        ),
      ).size;
    // The bar measures itself after the first paint, then settles on its row count.
    await expect.poll(rowCount).toBe(rows);
    for (const node of keys.querySelectorAll("button")) {
      const rect = node.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(-1);
      expect(rect.right).toBeLessThanOrEqual(width + 1);
      expect(rect.height).toBeGreaterThanOrEqual(34);
      expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth + 1);
    }
    expect(send).not.toHaveBeenCalled();
  });

  test("names every control and announces a chosen modifier", async () => {
    await page.viewport(390, 600);
    await render();
    for (const name of [
      "Escape",
      "Tab",
      "Ctrl",
      "Alt",
      "Shift",
      "Meta",
      "Up arrow",
      "Down arrow",
      "Left arrow",
      "Right arrow",
      "Enter",
      "Paste on the computer",
      "Keyboard tools",
      "Show keyboard",
    ])
      await expect.element(button(name)).toBeVisible();
    expect(page.getByRole("toolbar", { name: "Keyboard bar" }).elements()).toHaveLength(1);
    await tap("Alt");
    expect(button("Alt").element().getAttribute("aria-selected")).toBe("true");
    await expect
      .element(page.getByTestId("desktop-key-bar-pending"))
      .toHaveTextContent("Next key: Alt");
    await tap("Alt");
    expect(button("Alt").element().getAttribute("aria-selected")).toBe("false");
    expect(send).not.toHaveBeenCalled();
  });

  test("sends through the controller, then asks the viewer to return focus to the video", async () => {
    await page.viewport(390, 600);
    await render();
    await tap("Ctrl");
    await tap("Down arrow");
    expect(sent()).toEqual(["Control:down", "ArrowDown:down", "ArrowDown:up", "Control:up"]);
    expect(onKeySent).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.every(([, generation]) => generation === "session-a")).toBe(true);
  });

  test.each([
    [
      "view only or no control grant",
      { controlAllowed: false },
      "Take control to use the keyboard bar.",
    ],
    [
      "a lost connection",
      { connected: false },
      "The keyboard bar is available when the desktop is connected and ready.",
    ],
    [
      "a desktop that is not ready",
      { ready: false },
      "The keyboard bar is available when the desktop is connected and ready.",
    ],
    [
      "no session",
      { generation: null },
      "The keyboard bar is available when the desktop is connected and ready.",
    ],
  ] as const)(
    "%s disables every key, says why and sends nothing",
    async (_name, change, reason) => {
      admission = { ...admission, ...change };
      await page.viewport(390, 600);
      await render();
      await expect.element(page.getByText(reason, { exact: true })).toBeVisible();
      const keys = [
        ...page.getByTestId("desktop-key-bar-keys").element().querySelectorAll("button"),
      ];
      expect(keys.length).toBeGreaterThan(10);
      for (const node of keys) {
        expect((node as HTMLButtonElement).disabled).toBe(true);
        await act(async () => (node as HTMLElement).click());
      }
      expect(send).not.toHaveBeenCalled();
      expect(openTools).not.toHaveBeenCalled();
      expect(toggleKeyboard).not.toHaveBeenCalled();
    },
  );

  test("losing the grant after a modifier is chosen sends nothing and clears the modifier", async () => {
    await page.viewport(390, 600);
    await render();
    await tap("Shift");
    admission = { ...admission, controlAllowed: false };
    await tap("Tab");
    expect(send).not.toHaveBeenCalled();
    await expect
      .element(
        page.getByText(
          "The keyboard bar is unavailable. Check the connection and control permission.",
        ),
      )
      .toBeVisible();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(button("Shift").element().getAttribute("aria-selected")).toBe("false");
  });

  test("a new session replaces the bar and drops a modifier chosen for the old one", async () => {
    await page.viewport(390, 600);
    await render();
    await tap("Ctrl");
    admission = { ...admission, generation: "session-b" };
    await render();
    expect(button("Ctrl").element().getAttribute("aria-selected")).toBe("false");
    await tap("Tab");
    expect(sent()).toEqual(["Tab:down", "Tab:up"]);
    expect(send.mock.calls.every(([, generation]) => generation === "session-b")).toBe(true);
  });

  test("Keyboard tools opens the sheet and releases a pending modifier; the bar leaves while it is open", async () => {
    await page.viewport(390, 600);
    await render();
    await tap("Meta");
    await tap("Keyboard tools");
    expect(openTools).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    await render({ expanded: true });
    expect(page.getByTestId("desktop-key-bar").query()).toBeNull();
    await render({ expanded: false });
    expect(button("Meta").element().getAttribute("aria-selected")).toBe("false");
  });

  test("the keyboard key follows the viewer and is absent where the viewer has no text field", async () => {
    await page.viewport(390, 600);
    await render();
    await tap("Show keyboard");
    expect(toggleKeyboard).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    await render({ keyboardVisible: true });
    await expect.element(button("Hide keyboard")).toBeVisible();
    await render({ onToggleKeyboard: undefined, keyboardVisible: false });
    expect(page.getByRole("button", { name: /keyboard$/ }).query()).toBeNull();
    await expect.element(button("Keyboard tools")).toBeVisible();
  });

  test("lays out right to left without losing a key or its meaning", async () => {
    document.documentElement.dir = "rtl";
    try {
      await page.viewport(390, 600);
      await render();
      const left = button("Left arrow").element().getBoundingClientRect();
      const right = button("Right arrow").element().getBoundingClientRect();
      expect(left.left).toBeGreaterThan(right.left);
      await tap("Left arrow");
      expect(sent()).toEqual(["ArrowLeft:down", "ArrowLeft:up"]);
    } finally {
      document.documentElement.dir = "ltr";
    }
  });
});
