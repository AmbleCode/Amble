import { act, Fragment, StrictMode, type ElementType } from "react";
import { createElement } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { i18n } from "@/i18n/i18next";
import {
  DesktopKeyboardTools,
  type DesktopKeyboardToolsProps,
  type KeyboardToolsAdmission,
} from "./index";

declare const __KEYBOARD_EVIDENCE_DIR__: string;
const themeState = vi.hoisted(() => ({ dark: true, scale: 1 }));
// Exercise shipped components with the actual light/dark tokens, through the browser's
// existing Unistyles test seam. This is a component fixture, not installed native evidence.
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
let props: DesktopKeyboardToolsProps;
const send = vi.fn();
const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 1280, height: 844 },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
};

beforeEach(async () => {
  await i18n.changeLanguage("en");
  themeState.dark = true;
  themeState.scale = 1;
  send.mockReset();
  admission = { generation: "session-a", connected: true, controlAllowed: true, ready: true };
  props = { visible: true, admission, getAdmission: () => admission, sendKey: send };
  container = document.createElement("div");
  Object.assign(container.style, { width: "100%", boxSizing: "border-box", padding: "8px" });
  document.body.style.margin = "0";
  document.body.append(container);
  root = createRegistriesRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  await page.viewport(1280, 844);
});
async function render(change: Partial<DesktopKeyboardToolsProps> = {}) {
  props = { ...props, ...change };
  // The sheet library does not present under StrictMode's effect replay, which the app does not
  // use, so the phone sheet is mounted without it.
  const Wrapper = window.innerWidth < 600 ? Fragment : StrictMode;
  await act(async () =>
    root.render(
      <Wrapper>
        <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
          <DesktopKeyboardTools {...props} />
        </SafeAreaProvider>
      </Wrapper>,
    ),
  );
}
async function press(name: string) {
  // A compact sheet mounts its body after the press that opens it, as it does in the app, so wait
  // for the control instead of reading it once.
  await expect.element(page.getByRole("button", { name, exact: true })).toBeInTheDocument();
  const button = page.getByRole("button", { name, exact: true }).element() as HTMLElement;
  await act(async () => button.click());
}

test.each([
  ["dark", 320, 1],
  ["light", 320, 1],
  ["light-large", 320, 1.4],
  ["dark-wide", 768, 1],
] as const)(
  "themed %s palette fits %ipx with readable controls and balanced keys",
  async (name, width, scale) => {
    themeState.dark = name.startsWith("dark");
    themeState.scale = scale;
    document.body.style.backgroundColor = themeState.dark ? "#111111" : "#ffffff";
    await page.viewport(width, 568);
    await render();
    const launcherHeight = container.getBoundingClientRect().height;
    await press("Keyboard tools");
    await press("Function keys");
    await press("Ctrl modifier");
    expect(send).not.toHaveBeenCalled();
    await expect.element(page.getByText("Next key: Ctrl", { exact: true })).toBeVisible();
    const content = page.getByTestId("desktop-keyboard-tools-content").element();
    // The phone sheet slides in, so it is measured once it has stopped moving.
    let settledTop = Number.NaN;
    await expect
      .poll(
        () => {
          const previous = settledTop;
          settledTop = content.getBoundingClientRect().top;
          return settledTop === previous;
        },
        { interval: 250, timeout: 5000 },
      )
      .toBe(true);
    for (const button of content.querySelectorAll("button")) {
      const rect = button.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(width + 1);
      // Control geometry: 44 touch targets in the compact layout (segmented-control
      // segments sit 2px inside their control, so 40), 32 pointer-sized from md up (28 for a segment).
      expect(rect.height).toBeGreaterThanOrEqual(width < 600 ? 40 : 28);
    }
    const dialog = page
      .getByTestId("desktop-keyboard-tools-sheet")
      .element()
      .getBoundingClientRect();
    expect(dialog.top).toBeGreaterThanOrEqual(0);
    expect(dialog.bottom).toBeLessThanOrEqual(569);
    expect(container.getBoundingClientRect().height).toBe(launcherHeight);
    expect(container.scrollWidth).toBeLessThanOrEqual(width);
    // The normal app browser project has no capture define. Its behavior/layout
    // assertions are identical; the isolated capture owner adds screenshot output.
    if (typeof __KEYBOARD_EVIDENCE_DIR__ !== "undefined") {
      await page.screenshot({
        path: `${__KEYBOARD_EVIDENCE_DIR__}/keyboard-sheet-${name}-${width}x568.png`,
      });
    }
    await press("Left arrow");
    expect(send.mock.calls.map(([event]) => [event.key, event.down])).toEqual([
      ["Control", true],
      ["ArrowLeft", true],
      ["ArrowLeft", false],
      ["Control", false],
    ]);
    // Use an actual browser click here to exercise scrolling to the final key.
    await page.getByRole("button", { name: "F12", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "F12", exact: true })).toBeVisible();
    if (typeof __KEYBOARD_EVIDENCE_DIR__ !== "undefined" && width === 320) {
      await page.screenshot({
        path: `${__KEYBOARD_EVIDENCE_DIR__}/keyboard-sheet-${name}-320x568-function-keys.png`,
      });
    }
    expect(send.mock.calls.slice(4).map(([event]) => [event.key, event.down])).toEqual([
      ["F12", true],
      ["F12", false],
    ]);
  },
);

test("cancel, sheet close, hide, disconnect, revoke and generation replacement discard one-shot modifiers", async () => {
  await render();
  await press("Keyboard tools");
  await press("Ctrl modifier");
  await press("Cancel modifiers");
  await press("Escape");
  expect(send.mock.calls.map(([event]) => event.key)).toEqual(["Escape", "Escape"]);
  for (const action of ["collapse", "hide", "disconnect", "revoke", "replacement"] as const) {
    await press("Shift modifier");
    send.mockClear();
    if (action === "collapse") {
      await press("Close");
      await expect.poll(() => page.getByTestId("desktop-keyboard-tools-sheet").query()).toBeNull();
      await press("Keyboard tools");
    }
    if (action === "hide") {
      await render({ visible: false });
      await render({ visible: true });
      await press("Keyboard tools");
    }
    if (action === "disconnect" || action === "revoke") {
      admission = {
        ...admission,
        connected: action !== "disconnect",
        controlAllowed: action !== "revoke",
      };
      await render({ admission });
      expect(page.getByRole("button", { name: "Shift modifier", exact: true }).query()).toBeNull();
      admission = { ...admission, connected: true, controlAllowed: true };
      await render({ admission });
      await press("Keyboard tools");
    }
    if (action === "replacement") {
      admission = { ...admission, generation: "session-b" };
      await render({ admission });
      await press("Keyboard tools");
    }
    expect(send).not.toHaveBeenCalled();
    await press("Escape");
    expect(send.mock.calls.map(([event]) => event.key)).toEqual(["Escape", "Escape"]);
  }
});

test("fresh admission rejects stale UI actions, and host clipboard shortcuts are explicit", async () => {
  const onError = vi.fn();
  await render({ shortcutModifier: "Meta", onError });
  await press("Keyboard tools");
  await press("Meta+V · Paste host clipboard");
  expect(send.mock.calls.map(([event]) => event.key)).toEqual(["Meta", "v", "v", "Meta"]);
  send.mockClear();
  admission = { ...admission, ready: false };
  await press("Escape");
  expect(send).not.toHaveBeenCalled();
  await expect
    .element(
      page.getByText(
        "Keyboard tools are unavailable. Check the connection and control permission.",
      ),
    )
    .toBeVisible();
  admission = { ...admission, ready: true, generation: "replacement-without-render" };
  onError.mockClear();
  await press("Escape");
  expect(send).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

test("a user can choose Meta editing shortcuts without host metadata or a letter keyboard", async () => {
  await render();
  await press("Keyboard tools");
  await press("Shift modifier");
  await press("Meta / ⌘");
  expect(send).not.toHaveBeenCalled();
  await press("Meta+C · Copy");
  expect(send.mock.calls.map(([event]) => [event.key, event.down])).toEqual([
    ["Meta", true],
    ["c", true],
    ["c", false],
    ["Meta", false],
  ]);
  send.mockClear();
  await press("Close");
  await expect.poll(() => page.getByTestId("desktop-keyboard-tools-sheet").query()).toBeNull();
  await press("Keyboard tools");
  await press("Meta+V · Paste host clipboard");
  expect(send.mock.calls.map(([event]) => event.key)).toEqual(["Meta", "v", "v", "Meta"]);
  await press("Ctrl");
  await press("Ctrl+A · Select all");
  expect(send.mock.calls.slice(4).map(([event]) => event.key)).toEqual([
    "Control",
    "a",
    "a",
    "Control",
  ]);
});

test("view-only and hidden palettes cannot expose active key actions", async () => {
  admission = { ...admission, controlAllowed: false };
  await render({ admission });
  await expect
    .element(page.getByRole("button", { name: "Keyboard tools", exact: true }))
    .toBeDisabled();
  expect(send).not.toHaveBeenCalled();
  await render({ visible: false });
  expect(container.textContent).toBe("");
});
