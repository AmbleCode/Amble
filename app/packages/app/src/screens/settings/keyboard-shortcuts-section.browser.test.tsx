import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { darkTheme, lightTheme } from "@/styles/theme";
import { KeyboardShortcutsSection } from "./keyboard-shortcuts-section";

const NEW_WORKSPACE_BINDING = "workspace-new-cmd-n-mac";

// The installed platform is immutable and cached. Supply the platform port to
// inspect both OS presentations in one browser while keeping real formatting.
const shortcutOsFixture = vi.hoisted(() => ({ isMac: true }));
vi.mock("@/utils/shortcut-platform", () => ({
  getShortcutOs: () => (shortcutOsFixture.isMac ? "mac" : "non-mac"),
}));

vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));

// The shared icon stub returns null. Screenshots and the clear X need real geometry, so this
// test owns visible SVG doubles for the icons the section actually renders while keeping every
// other lucide export from the stub.
vi.mock("lucide-react-native", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("lucide-react-native");
  const ReactModule = await import("react");

  function createIcon(render: (color: string) => React.ReactNode) {
    return function IconDouble({
      size = 14,
      color = "currentColor",
    }: {
      size?: number;
      color?: string;
    }) {
      const svgProps: React.SVGProps<SVGSVGElement> = {
        width: size,
        height: size,
        viewBox: "0 0 20 20",
        fill: "none",
        stroke: color,
        strokeWidth: 2,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
      };
      return ReactModule.createElement("svg", svgProps, render(color));
    };
  }

  return {
    ...actual,
    Search: createIcon((color) => [
      ReactModule.createElement("circle", { key: "lens", cx: 9, cy: 9, r: 5, stroke: color }),
      ReactModule.createElement("line", {
        key: "handle",
        x1: 13,
        y1: 13,
        x2: 17,
        y2: 17,
        stroke: color,
      }),
    ]),
    X: createIcon((color) => [
      ReactModule.createElement("line", { key: "a", x1: 5, y1: 5, x2: 15, y2: 15, stroke: color }),
      ReactModule.createElement("line", { key: "b", x1: 15, y1: 5, x2: 5, y2: 15, stroke: color }),
    ]),
    MoreHorizontal: createIcon((color) => [
      ReactModule.createElement("circle", { key: "1", cx: 4, cy: 10, r: 1.6, fill: color }),
      ReactModule.createElement("circle", { key: "2", cx: 10, cy: 10, r: 1.6, fill: color }),
      ReactModule.createElement("circle", { key: "3", cx: 16, cy: 10, r: 1.6, fill: color }),
    ]),
    Pencil: createIcon((color) => [
      ReactModule.createElement("path", {
        key: "body",
        d: "M4 16 L13 7 L16 10 L7 19 Z",
        fill: color,
      }),
    ]),
    Undo2: createIcon((color) => [
      ReactModule.createElement("path", {
        key: "arrow",
        d: "M8 6 L4 10 L8 14 M4 10 H12 A4 4 0 0 1 12 18",
        stroke: color,
      }),
    ]),
  };
});

// Translation is a boundary, but the strings are real: resolve the shipped English resource so
// the rendered labels (and screenshots) are the product copy rather than test stubs.
vi.mock("react-i18next", async () => {
  const { en } = await import("@/features/navigation/i18n-overlay/locales/en");
  function resolveEnglish(key: string): string {
    const value = key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        en,
      );
    return typeof value === "string" ? value : key;
  }
  return {
    initReactI18next: { type: "3rdParty", init: () => undefined },
    useTranslation: () => ({
      t: (key: string, values: Record<string, string | number> = {}) =>
        resolveEnglish(key).replace(/\{\{(\w+)\}\}/gu, (_match, name: string) =>
          String(values[name]),
        ),
    }),
  };
});

/**
 * Screen focus is a navigation boundary. It stays controllable so the blur-clears-query behavior
 * can be driven without remounting the section.
 */
const focusFixture = vi.hoisted(() => {
  let focused = true;
  const listeners = new Set<() => void>();
  return {
    isFocused: () => focused,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (next: boolean) => {
      focused = next;
      for (const listener of listeners) listener();
    },
    reset: () => {
      focused = true;
      for (const listener of listeners) listener();
    },
  };
});

vi.mock("expo-router/react-navigation", async () => {
  const ReactModule = await import("react");
  return {
    useIsFocused: () =>
      ReactModule.useSyncExternalStore(focusFixture.subscribe, focusFixture.isFocused),
  };
});

/**
 * The override store is persisted state owned by `@/hooks/use-keyboard-shortcut-overrides`.
 * Substituting an in-memory adapter keeps the component on its real read/write path without an
 * AsyncStorage or React Query provider.
 */
const overrideStore = vi.hoisted(() => {
  let overrides: Record<string, string | null> = {};
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    get: () => overrides,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (bindingId: string, combo: string | null) => {
      overrides = { ...overrides, [bindingId]: combo };
      emit();
    },
    remove: (bindingId: string) => {
      const next = { ...overrides };
      delete next[bindingId];
      overrides = next;
      emit();
    },
    reset: () => {
      overrides = {};
      emit();
    },
  };
});

vi.mock("@/hooks/use-keyboard-shortcut-overrides", async () => {
  const ReactModule = await import("react");
  return {
    useKeyboardShortcutOverrides: () => {
      const overrides = ReactModule.useSyncExternalStore(
        overrideStore.subscribe,
        overrideStore.get,
      );
      return {
        overrides,
        isLoading: false,
        hasOverrides: Object.keys(overrides).length > 0,
        setOverride: async (bindingId: string, combo: string) =>
          overrideStore.set(bindingId, combo),
        clearOverride: async (bindingId: string) => overrideStore.set(bindingId, null),
        removeOverride: async (bindingId: string) => overrideStore.remove(bindingId),
        resetAll: async () => overrideStore.reset(),
      };
    },
  };
});

const themeFixture = vi.hoisted(() => ({ mode: "dark" as "dark" | "light" }));

// The real menu animates its surface with Reanimated layout keyframes. Keep the real Menu,
// measurements, and keyboard events, but render `Animated.View` as a static RN View and resolve
// timing to its target: the animation never settles under Playwright otherwise, and its teardown
// throws on a null layout node. Mirrors workspace-hover-card.browser.test.tsx.
vi.mock("react-native-reanimated", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-reanimated")>();
  const ReactModule = await import("react");
  const { View } = await import("react-native");
  return {
    ...actual,
    default: {
      ...actual.default,
      View: ReactModule.forwardRef(function StaticAnimatedView(
        {
          entering: _entering,
          exiting: _exiting,
          ...props
        }: React.ComponentProps<typeof View> & { entering?: unknown; exiting?: unknown },
        ref: React.Ref<React.ComponentRef<typeof View>>,
      ) {
        return ReactModule.createElement(View, { ...props, ref });
      }),
    },
    useAnimatedStyle: (style: () => object) => style(),
    useDerivedValue: (value: () => unknown) => ({ value: value() }),
    withTiming: (value: unknown) => value,
    withSpring: (value: unknown) => value,
    withDelay: (_delay: number, value: unknown) => value,
  };
});

// Real product palettes and RN-web primitives; native Unistyles registration is a device gate.
vi.mock("react-native-unistyles", async () => {
  const ReactModule = await import("react");
  const palettes = await import("@/styles/theme");
  const current = () => (themeFixture.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  type Styles = Record<string, unknown>;
  const absoluteFillObject = { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 };
  return {
    useUnistyles: () => ({ theme: current(), rt: {}, breakpoint: undefined }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      absoluteFillObject,
      absoluteFill: absoluteFillObject,
      hairlineWidth: 1,
      flatten: (style: unknown) => style,
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    // Forward refs: `SearchField` clears through a handle, so the themed input must not drop it.
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      ReactModule.forwardRef(function Themed(
        { uniProps, ...props }: { uniProps?: (theme: ReturnType<typeof current>) => object },
        ref,
      ) {
        return ReactModule.createElement(Component, {
          ...props,
          ...(ref ? { ref } : {}),
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      }),
  };
});

beforeAll(() => {
  // `getIsElectronRuntime`/`getShortcutOs` read the desktop bridge. The section is desktop-only.
  (window as unknown as { paseoDesktop?: unknown }).paseoDesktop = { platform: "darwin" };
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterAll(() => {
  delete (window as unknown as { paseoDesktop?: unknown }).paseoDesktop;
  vi.unstubAllGlobals();
});

beforeEach(() => {
  focusFixture.reset();
});

interface Mounted {
  container: HTMLElement;
  root: Root;
  unmount: () => Promise<void>;
}

function mount(width: number): Mounted {
  document.body.style.margin = "0";
  const container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.boxSizing = "border-box";
  container.style.padding = "16px";
  document.body.append(container);
  const root = createRoot(container);
  return {
    container,
    root,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

function waitForText(container: HTMLElement, text: string) {
  return expect.poll(() => container.textContent ?? "").toContain(text);
}

function waitForMissingText(container: HTMLElement, text: string) {
  return expect.poll(() => container.textContent ?? "").not.toContain(text);
}

/**
 * The settings column must not scroll sideways: the rail, the section cards, and every shortcut row
 * have to fit the viewport they were rendered into.
 */
function expectNoHorizontalOverflow(container: HTMLElement) {
  expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
  const rail = container.querySelector<HTMLElement>(
    '[data-testid="keyboard-shortcuts-search-rail"]',
  );
  if (rail) {
    expect(rail.scrollWidth).toBeLessThanOrEqual(rail.clientWidth + 1);
  }
  for (const row of container.querySelectorAll<HTMLElement>('[data-testid^="shortcut-row-"]')) {
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
  }
}

async function openRowMenu(rowId: string): Promise<void> {
  await page.getByTestId(`shortcut-actions-${rowId}`).click();
  await expect.element(page.getByTestId(`shortcut-bind-${rowId}`)).toBeVisible();
}

test.each([
  { width: 320, platform: "darwin", mode: "dark" as const },
  { width: 1024, platform: "darwin", mode: "light" as const },
  { width: 320, platform: "win32", mode: "light" as const },
  { width: 1024, platform: "win32", mode: "dark" as const },
])(
  "shows and searches editable remote desktop shortcuts at $width px on $platform",
  async ({ width, platform, mode }) => {
    await page.viewport(width, 1000);
    shortcutOsFixture.isMac = platform === "darwin";
    themeFixture.mode = mode;
    const palette = mode === "dark" ? darkTheme : lightTheme;
    overrideStore.reset();
    const { container, root, unmount } = mount(width);
    container.style.backgroundColor = palette.colors.surface0;
    container.style.color = palette.colors.foreground;
    try {
      await act(async () => root.render(<KeyboardShortcutsSection />));
      const search = page.getByTestId("keyboard-shortcuts-search-input");
      await search.fill("remote desktop");
      // The section heading; a workspace-tab row of the same name also matches the search.
      await expect
        .element(page.getByRole("heading", { name: "Remote Desktop", exact: true }))
        .toBeVisible();
      const close = page.getByTestId("shortcut-row-remote-desktop-disconnect");
      const escape = page.getByTestId("shortcut-row-remote-desktop-exit-fullscreen");
      await expect.element(close).toHaveTextContent("Close Remote Desktop");
      await expect
        .element(close)
        .toHaveTextContent(platform === "darwin" ? "⌃⌥⇧Q" : "Ctrl+Alt+Shift+Q");
      await expect.element(escape).toHaveTextContent("Esc");
      await expect
        .element(escape)
        .toHaveTextContent("Leaves the remote desktop session connected.");
      await expect
        .element(page.getByTestId("shortcut-actions-remote-desktop-disconnect"))
        .toBeVisible();
      await expect
        .element(page.getByTestId("shortcut-actions-remote-desktop-exit-fullscreen"))
        .toBeVisible();
      expectNoHorizontalOverflow(container);
      await page.screenshot({
        path: `../../../.vitest-screenshots/remote-desktop-shortcuts-${platform}-${width}.png`,
        fullPage: false,
      });
      await search.fill("ctrl+alt+shift+q");
      await expect.element(close).toBeVisible();
      await expect.element(escape).not.toBeInTheDocument();
      await search.fill("esc");
      await expect.element(escape).toBeVisible();
      await expect.element(close).not.toBeInTheDocument();
    } finally {
      await unmount();
      shortcutOsFixture.isMac = true;
    }
  },
);

test.each([320, 1024])(
  "edits both remote desktop shortcuts with all existing actions at %ipx",
  async (width) => {
    await page.viewport(width, 1000);
    shortcutOsFixture.isMac = true;
    themeFixture.mode = "dark";
    overrideStore.reset();
    const { container, root, unmount } = mount(width);
    container.style.backgroundColor = darkTheme.colors.surface0;
    try {
      await act(async () => root.render(<KeyboardShortcutsSection />));
      const search = page.getByTestId("keyboard-shortcuts-search-input");
      await search.fill("remote desktop");
      for (const id of ["remote-desktop-disconnect", "remote-desktop-exit-fullscreen"]) {
        const row = page.getByTestId(`shortcut-row-${id}`);
        await openRowMenu(id);
        await page.getByTestId(`shortcut-bind-${id}`).click();
        await expect.element(page.getByTestId(`shortcut-cancel-${id}`)).toBeVisible();
        await act(async () => userEvent.keyboard("{Control>}k{/Control}{Control>}q{/Control}"));
        await page.getByTestId(`shortcut-done-${id}`).click();
        expect(overrideStore.get()[id]).toBe("Ctrl+K Ctrl+Q");
        await expect.element(row).toHaveTextContent("⌃K");
        await expect.element(row).toHaveTextContent("⌃Q");
        await openRowMenu(id);
        await page.getByTestId(`shortcut-bind-${id}`).click();
        await page.getByTestId(`shortcut-cancel-${id}`).click();
        expect(overrideStore.get()[id]).toBe("Ctrl+K Ctrl+Q");
        await openRowMenu(id);
        await page.getByTestId(`shortcut-clear-${id}`).click();
        await expect.element(row).toHaveTextContent("Not set");
        expect(overrideStore.get()[id]).toBeNull();
        await openRowMenu(id);
        await expect.element(page.getByTestId(`shortcut-bind-${id}`)).toHaveTextContent("Bind");
        await page.getByTestId(`shortcut-reset-${id}`).click();
        expect(overrideStore.get()[id]).toBeUndefined();
        await expect.element(row).not.toHaveTextContent("Not set");
      }
      await act(async () => {
        overrideStore.set("remote-desktop-disconnect", null);
        overrideStore.set("remote-desktop-exit-fullscreen", "Ctrl+E");
      });
      await page.getByTestId("shortcut-reset-all").click();
      expect(overrideStore.get()).toEqual({});
      await expect
        .element(page.getByTestId("shortcut-row-remote-desktop-disconnect"))
        .toHaveTextContent("⌃⌥⇧Q");
      await expect
        .element(page.getByTestId("shortcut-row-remote-desktop-exit-fullscreen"))
        .toHaveTextContent("Esc");
      expectNoHorizontalOverflow(container);
    } finally {
      await unmount();
    }
  },
);

test.each([390, 1024])(
  "searches labels, effective remaps, unassigned rows and the empty/clear states at %ipx",
  async (width) => {
    await page.viewport(width, 1000);
    const mounted = mount(width);
    const { container, root, unmount } = mounted;
    try {
      for (const mode of ["dark", "light"] as const) {
        themeFixture.mode = mode;
        const palette = mode === "dark" ? darkTheme : lightTheme;
        container.style.backgroundColor = palette.colors.surface0;
        container.style.color = palette.colors.foreground;
        overrideStore.reset();
        overrideStore.set(NEW_WORKSPACE_BINDING, "Cmd+Shift+K");

        await act(async () => root.render(<KeyboardShortcutsSection key={mode} />));
        await waitForText(container, "New");

        const search = page.getByTestId("keyboard-shortcuts-search-input");

        await search.fill("interrupt");
        await waitForText(container, "Interrupt agent");
        await waitForMissingText(container, "New");

        await search.fill("command+shift+k");
        await waitForText(container, "New");

        await search.fill("command+n");
        await expect.element(page.getByTestId("keyboard-shortcuts-search-empty")).toBeVisible();

        await act(async () => overrideStore.set(NEW_WORKSPACE_BINDING, null));
        // The row's label is "New"; an unassigned row is still found by it.
        await search.fill("new");
        await waitForText(container, "New");
        await waitForText(container, "Not set");

        await search.fill("no matching shortcut");
        await expect.element(page.getByTestId("keyboard-shortcuts-search-empty")).toBeVisible();

        await page.getByTestId("keyboard-shortcuts-search-clear").click();
        await waitForText(container, "New");
        await expect
          .element(page.getByTestId("keyboard-shortcuts-search-empty"))
          .not.toBeInTheDocument();

        expectNoHorizontalOverflow(container);

        await page.screenshot({
          path: `../../../.vitest-screenshots/keyboard-shortcuts-${mode}-${width}.png`,
          fullPage: false,
        });
      }
    } finally {
      await unmount();
    }
  },
);

test.each([390, 1024])(
  "captures, rebinds, cancels and yields the keyboard to search typing at %ipx",
  async (width) => {
    await page.viewport(width, 1000);
    themeFixture.mode = "dark";
    const mounted = mount(width);
    const { container, root, unmount } = mounted;
    container.style.backgroundColor = darkTheme.colors.surface0;
    container.style.color = darkTheme.colors.foreground;
    overrideStore.reset();
    // A standing override keeps Reset all on the rail so its capture-time disabled state is real.
    overrideStore.set("sidebar-toggle-left-mac-cmd-b", "Cmd+Shift+L");
    try {
      await act(async () => root.render(<KeyboardShortcutsSection />));
      await waitForText(container, "New");

      const search = page.getByTestId("keyboard-shortcuts-search-input");

      // Search stays interactive while a shortcut is capturing: typing into it cancels the
      // capture and filters, and Reset all is the only control that is disabled.
      await page.getByTestId("shortcut-actions-new-workspace").click();
      await page.getByTestId("shortcut-bind-new-workspace").click();
      await expect.element(page.getByTestId("shortcut-cancel-new-workspace")).toBeVisible();
      await act(async () => {});
      const resetAll = page.getByTestId("shortcut-reset-all");
      await expect.element(resetAll).toBeDisabled();

      const input = page
        .getByTestId("keyboard-shortcuts-search-input")
        .element() as HTMLInputElement;
      await act(async () => input.focus());
      await act(async () => {
        await userEvent.keyboard("interrupt");
      });

      expect(input.value).toBe("interrupt");
      await expect
        .element(page.getByTestId("shortcut-cancel-new-workspace"))
        .not.toBeInTheDocument();
      await waitForText(container, "Interrupt agent");
      await expect.element(resetAll).toBeEnabled();

      await page.getByTestId("keyboard-shortcuts-search-clear").click();
      await waitForText(container, "New");

      // A captured chord saves, the row renders it, and search finds the new keys.
      await page.getByTestId("shortcut-actions-new-workspace").click();
      await page.getByTestId("shortcut-bind-new-workspace").click();
      await expect.element(page.getByTestId("shortcut-cancel-new-workspace")).toBeVisible();
      await act(async () => {});

      await act(async () => {
        await userEvent.keyboard("{Meta>}{Shift>}k{/Shift}{/Meta}");
      });
      await expect.element(page.getByTestId("shortcut-done-new-workspace")).toBeVisible();
      await page.getByTestId("shortcut-done-new-workspace").click();

      await waitForText(container, "⇧⌘K");

      await search.fill("command+shift+k");
      await waitForText(container, "New");

      await search.fill("command+n");
      await expect.element(page.getByTestId("keyboard-shortcuts-search-empty")).toBeVisible();

      // Cancelling capture keeps the previous binding.
      await search.fill("");
      await page.getByTestId("shortcut-actions-new-workspace").click();
      await page.getByTestId("shortcut-bind-new-workspace").click();
      await expect.element(page.getByTestId("shortcut-cancel-new-workspace")).toBeVisible();
      await page.getByTestId("shortcut-cancel-new-workspace").click();
      await expect.element(page.getByTestId("shortcut-done-new-workspace")).not.toBeInTheDocument();
      await waitForText(container, "⇧⌘K");

      expectNoHorizontalOverflow(container);

      await page.screenshot({
        path: `../../../.vitest-screenshots/keyboard-shortcuts-rebind-${width}.png`,
        fullPage: false,
      });
    } finally {
      await unmount();
    }
  },
);

test("renders row notes and drives Clear, Reset and Reset all through the real menu", async () => {
  await page.viewport(1024, 1000);
  themeFixture.mode = "dark";
  overrideStore.reset();
  overrideStore.set(NEW_WORKSPACE_BINDING, "Cmd+Shift+K");
  const { container, root, unmount } = mount(1024);
  container.style.backgroundColor = darkTheme.colors.surface0;
  container.style.color = darkTheme.colors.foreground;
  try {
    await act(async () => root.render(<KeyboardShortcutsSection />));
    await waitForText(container, "New");
    const search = page.getByTestId("keyboard-shortcuts-search-input");

    // The note renders under its label, so the text the search index matches is visible copy.
    await search.fill("text field");
    await waitForText(container, "Show keyboard shortcuts");
    await waitForText(container, "Available when focus is not in a text field or terminal.");
    await page.getByTestId("keyboard-shortcuts-search-clear").click();
    await waitForText(container, "New");

    // Clear unassigns the rebound shortcut.
    await openRowMenu("new-workspace");
    await page.getByTestId("shortcut-clear-new-workspace").click();
    await waitForText(container, "Not set");
    await waitForMissingText(container, "⇧⌘K");

    // Reset restores the shipped default.
    await openRowMenu("new-workspace");
    await page.getByTestId("shortcut-reset-new-workspace").click();
    await waitForText(container, "⌘N");
    await waitForMissingText(container, "Not set");

    // Reset all clears every override, then stops rendering itself.
    await act(async () => overrideStore.set(NEW_WORKSPACE_BINDING, "Cmd+Shift+K"));
    await waitForText(container, "⇧⌘K");
    await expect.element(page.getByTestId("shortcut-reset-all")).toBeEnabled();
    await page.getByTestId("shortcut-reset-all").click();
    await waitForText(container, "⌘N");
    await waitForMissingText(container, "⇧⌘K");
    await expect.element(page.getByTestId("shortcut-reset-all")).not.toBeInTheDocument();
  } finally {
    await unmount();
  }
});

test("clears the search query when the settings screen loses focus", async () => {
  await page.viewport(1024, 1000);
  themeFixture.mode = "dark";
  overrideStore.reset();
  const { container, root, unmount } = mount(1024);
  container.style.backgroundColor = darkTheme.colors.surface0;
  container.style.color = darkTheme.colors.foreground;
  try {
    await act(async () => root.render(<KeyboardShortcutsSection />));
    await waitForText(container, "New");

    const search = page.getByTestId("keyboard-shortcuts-search-input");
    await search.fill("interrupt");
    await waitForText(container, "Interrupt agent");
    await waitForMissingText(container, "New");

    await act(async () => focusFixture.set(false));

    await expect.element(page.getByTestId("keyboard-shortcuts-search-input")).toHaveValue("");
    await waitForText(container, "New");
    await waitForText(container, "Interrupt agent");
    expectNoHorizontalOverflow(container);
  } finally {
    await unmount();
  }
});
