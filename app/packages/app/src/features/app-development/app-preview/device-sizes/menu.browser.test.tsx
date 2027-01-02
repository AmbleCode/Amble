import {
  createElement,
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useState,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { SafeAreaFrameContext, SafeAreaInsetsContext } from "react-native-safe-area-context";
import {
  PreviewCustomDimensions,
  PreviewDimensionsPicker,
  usePreviewDimensions,
} from "../dimensions";
import { DEVICE_SIZE_PRESETS, DEVICE_TYPES } from "./catalog";
import { useCustomSizeStore } from "./custom-store";
import type { BrowserViewport } from "@/desktop/browser/store";
import { darkTheme, lightTheme, type Theme } from "@/styles/theme";

const fixture = vi.hoisted(() => ({
  theme: "dark",
  width: 1280,
  storage: new Map<string, string>(),
}));
const sheetOverlayStyle: CSSProperties = { position: "fixed", inset: 0, zIndex: 100 };
const sheetBackdropStyle: CSSProperties = {
  position: "absolute",
  inset: 0,
  border: 0,
  background: "rgba(0,0,0,0.45)",
};
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => fixture.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      fixture.storage.set(key, value);
    },
    removeItem: async (key: string) => {
      fixture.storage.delete(key);
    },
  },
}));
// The repository's native presenter stub renders nothing. Adapt only that boundary
// to a bounded DOM sheet; the production menu, pages, fields and responsive rows remain real.
// Native Gorhom animation and physical keyboards require installed-device acceptance.
vi.mock("@gorhom/bottom-sheet", async () => ({
  // The stub carries every other name the app imports from the package.
  ...(await import("../../../../../test-stubs/gorhom-bottom-sheet")),
  BottomSheetModal: forwardRef(function Sheet(
    {
      children,
      onChange,
      onDismiss,
      maxDynamicContentSize,
      backgroundStyle,
      handleIndicatorStyle,
    }: {
      children: ReactNode;
      onChange?: (index: number) => void;
      onDismiss?: () => void;
      maxDynamicContentSize: number;
      backgroundStyle: CSSProperties;
      handleIndicatorStyle: CSSProperties;
    },
    ref,
  ) {
    const [presented, setPresented] = useState(false);
    const surfaceStyle = useMemo<CSSProperties>(
      () => ({
        ...backgroundStyle,
        position: "absolute",
        bottom: 0,
        left: 0,
        right: 0,
        display: "flex",
        flexDirection: "column",
        maxHeight: maxDynamicContentSize,
        overflow: "hidden",
        borderStyle: "solid",
      }),
      [backgroundStyle, maxDynamicContentSize],
    );
    const indicatorStyle = useMemo<CSSProperties>(
      () => ({
        ...handleIndicatorStyle,
        alignSelf: "center",
        margin: 8,
        flexShrink: 0,
        borderRadius: 4,
      }),
      [handleIndicatorStyle],
    );
    const dismiss = useCallback(() => {
      setPresented(false);
      onChange?.(-1);
      onDismiss?.();
    }, [onChange, onDismiss]);
    useImperativeHandle(
      ref,
      () => ({
        present: () => {
          setPresented(true);
          onChange?.(0);
        },
        dismiss,
      }),
      [dismiss, onChange],
    );
    return presented
      ? createPortal(
          <div style={sheetOverlayStyle}>
            <button
              aria-label="Close device size menu"
              type="button"
              onClick={dismiss}
              style={sheetBackdropStyle}
            />
            <div data-testid="compact-sheet-adapter" style={surfaceStyle}>
              <div style={indicatorStyle} />
              {children}
            </div>
          </div>,
          document.body,
        )
      : null;
  }),
  BottomSheetScrollView: ({
    children,
    contentContainerStyle,
    testID,
  }: {
    children: ReactNode;
    contentContainerStyle: CSSProperties;
    testID: string;
  }) => {
    const scrollStyle = useMemo<CSSProperties>(
      () => ({ ...contentContainerStyle, overflowY: "auto", flexShrink: 1, minHeight: 0 }),
      [contentContainerStyle],
    );
    return (
      <div data-testid={testID} style={scrollStyle}>
        {children}
      </div>
    );
  },
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: dark, lightTheme: light } = await import("@/styles/theme");
  const theme = () => (fixture.theme === "dark" ? dark : light);
  const breakpoint = () => {
    if (fixture.width < 576) return "xs";
    if (fixture.width < 720) return "sm";
    return "md";
  };
  const responsive = (value: unknown): unknown => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if (
      "xs" in record &&
      Object.keys(record).every((key) => ["xs", "sm", "md", "lg", "xl"].includes(key))
    )
      return fixture.width >= 720 && "md" in record ? record.md : record.xs;
    return Object.fromEntries(Object.entries(record).map(([key, item]) => [key, responsive(item)]));
  };
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: breakpoint() },
    }),
    withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...mapping?.(theme()),
          ...props,
          ...uniProps?.(theme()),
        });
      },
    UnistylesRuntime: { themeName: fixture.theme },
    StyleSheet: {
      create: <T extends object>(styles: T | ((value: Theme) => T)) =>
        new Proxy({} as T, {
          get: (_target, key) =>
            responsive(Reflect.get(typeof styles === "function" ? styles(theme()) : styles, key)),
        }),
    },
  };
});

const container = document.createElement("div");
document.body.append(container);
const root = createRegistriesRoot(container);
const changes: BrowserViewport[] = [];
const toolbarStyle = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" } as const;
function Fixture({
  scopeKey = "browser-one",
  initial = { mode: "responsive" },
}: {
  scopeKey?: string;
  initial?: BrowserViewport;
}) {
  const [viewport, setViewport] = useState(initial);
  const change = useCallback((value: BrowserViewport) => {
    changes.push(value);
    setViewport(value);
  }, []);
  const select = useCallback(
    (id: string) => {
      const preset = DEVICE_SIZE_PRESETS.find((item) => item.id === id)!;
      change(
        preset.width && preset.height
          ? { mode: "fixed", width: preset.width, height: preset.height }
          : { mode: "responsive" },
      );
    },
    [change],
  );
  const selectedId =
    viewport.mode === "responsive"
      ? "responsive"
      : (DEVICE_SIZE_PRESETS.find(
          (preset) => preset.width === viewport.width && preset.height === viewport.height,
        )?.id ?? null);
  const dimensions = usePreviewDimensions({
    scopeKey,
    viewport,
    presets: DEVICE_SIZE_PRESETS,
    selectedId,
    onSelectPreset: select,
  });
  return (
    <>
      <ReducedMotionConfig mode={ReduceMotion.Always} />
      <div style={toolbarStyle}>
        <PreviewDimensionsPicker
          dimensions={dimensions}
          onChange={change}
          label="Preview dimensions"
        />
        <PreviewCustomDimensions dimensions={dimensions} onChange={change} />
      </div>
      <input aria-label="Retained app draft" defaultValue="" />
    </>
  );
}
beforeEach(async () => {
  await useCustomSizeStore.persist.rehydrate();
  useCustomSizeStore.setState({ sizes: [] });
  fixture.theme = "dark";
  changes.length = 0;
});
afterEach(() => {
  flushSync(() => root.render(null));
  document.body.style.zoom = "";
});
afterAll(() => {
  root.unmount();
  container.remove();
});
async function render(width = 1280, theme = "dark", scopeKey = "browser-one", height = 900) {
  fixture.theme = theme;
  fixture.width = width;
  await page.viewport(width, height);
  document.body.style.margin = "0";
  document.body.style.background = (theme === "dark" ? darkTheme : lightTheme).colors.surface0;
  container.style.cssText = "padding:16px;box-sizing:border-box;max-width:100%";
  flushSync(() =>
    root.render(<FixtureProviders width={width} height={height} scopeKey={scopeKey} />),
  );
}
function FixtureProviders({
  width,
  height,
  scopeKey,
}: {
  width: number;
  height: number;
  scopeKey: string;
}) {
  const frame = useMemo(() => ({ x: 0, y: 0, width, height }), [width, height]);
  const insets = useMemo(
    () => ({ top: width < 720 ? 24 : 0, right: 0, bottom: width < 720 ? 34 : 0, left: 0 }),
    [width],
  );
  return (
    <SafeAreaFrameContext.Provider value={frame}>
      <SafeAreaInsetsContext.Provider value={insets}>
        <BottomSheetModalProvider>
          <Fixture scopeKey={scopeKey} />
        </BottomSheetModalProvider>
      </SafeAreaInsetsContext.Provider>
    </SafeAreaFrameContext.Provider>
  );
}
async function open() {
  await page.getByTestId("studio-dimensions").click();
}
async function addSize() {
  await open();
  await page.getByTestId("studio-saved-sizes").click();
  await page.getByTestId("studio-add-size").click();
}
/** A menu surface stays off-screen until it has been measured, and its items show before that. */
async function waitUntilPlaced(testId: string) {
  await expect
    .poll(() => page.getByTestId(testId).element().getBoundingClientRect().left)
    .toBeGreaterThanOrEqual(0);
}
function assertBounds(element: Element, width: number, height = 900) {
  const bounds = element.getBoundingClientRect();
  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(width + 1);
  expect(bounds.bottom).toBeLessThanOrEqual(height + 1);
}

for (const theme of ["dark", "light"])
  for (const [width, height] of [
    [320, 568],
    [390, 664],
  ]) {
    test(`${theme} compact sheet scrolls and handles long custom sizes at ${width}×${height}`, async () => {
      await render(width, theme, "browser-one", height);
      expect(
        page.getByTestId("studio-dimensions").element().getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(44);
      expect(
        page.getByTestId("studio-rotate").element().getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(44);
      await open();
      await expect.element(page.getByTestId("compact-sheet-adapter")).toBeVisible();
      await page.screenshot({
        path: `../../../../../../../../output/preview-device-menu-20261011/${theme}-${width}-short-root.png`,
      });
      assertBounds(page.getByTestId("compact-sheet-adapter").element(), width, height);
      const scroller = page.getByTestId("studio-device-menu-content").element();
      expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
      expect(
        page.getByTestId("studio-type-phones").element().getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(40);
      await page.getByTestId("studio-saved-sizes").click();
      await page.getByTestId("studio-add-size").click();
      const name = "Checkout kiosk for the international customer support and returns desk";
      await page.getByTestId("studio-save-name").fill(name);
      await page.getByTestId("studio-save-width").fill("320");
      await page.getByTestId("studio-save-height").fill("568.5");
      await page.getByTestId("studio-save-size").click();
      await expect.element(page.getByRole("alert")).toBeVisible();
      expect(changes).toEqual([]);
      await page.screenshot({
        path: `../../../../../../../../output/preview-device-menu-20261011/${theme}-${width}-short-custom.png`,
      });
      for (const id of [
        "studio-save-name",
        "studio-save-width",
        "studio-save-height",
        "studio-save-size",
      ])
        assertBounds(page.getByTestId(id).element(), width, height);
      await page.getByTestId("studio-save-height").fill("568");
      await page.getByTestId("studio-save-size").click();
      expect(changes.at(-1)).toEqual({ mode: "fixed", width: 320, height: 568 });
      await expect.element(page.getByTestId("studio-dimensions")).toHaveTextContent(name);
      assertBounds(page.getByTestId("studio-dimensions").element(), width, height);
      await open();
      await page.getByTestId("studio-saved-sizes").click();
      await page.screenshot({
        path: `../../../../../../../../output/preview-device-menu-20261011/${theme}-${width}-short-saved.png`,
      });
      const id = useCustomSizeStore.getState().sizes[0].id;
      assertBounds(page.getByTestId(`studio-saved-${id}`).element(), width, height);
      expect(
        page.getByTestId(`studio-remove-${id}`).element().getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(44);
      await page.getByTestId(`studio-remove-${id}`).click();
      await expect.element(page.getByText("No saved sizes yet")).toBeVisible();
      expect(changes).toHaveLength(1);
    });
  }

for (const theme of ["dark", "light"])
  for (const width of [320, 390, 768, 1440]) {
    test(`${theme} device menu fits ${width}px and browses type → manufacturer → device`, async () => {
      await render(width, theme);
      await open();
      for (const type of DEVICE_TYPES)
        await expect.element(page.getByTestId(`studio-type-${type.id}`)).toBeVisible();
      await page.screenshot({
        path: `../../../../../../../../output/preview-device-menu-20261011/${theme}-${width}-types.png`,
      });
      await waitUntilPlaced("studio-type-phones");
      assertBounds(page.getByTestId("studio-type-phones").element(), width);
      await page.getByTestId("studio-type-phones").click();
      await expect.element(page.getByTestId("studio-brand-phones-Samsung")).toBeVisible();
      await page.getByTestId("studio-brand-phones-Samsung").click();
      await expect.element(page.getByTestId("studio-preset-galaxy-s20-ultra")).toBeVisible();
      expect(
        page.getByTestId("studio-preset-galaxy-s20-ultra").element().querySelector("[data-icon]"),
      ).not.toBeNull();
      await waitUntilPlaced("studio-preset-galaxy-s20-ultra");
      assertBounds(page.getByTestId("studio-preset-galaxy-s20-ultra").element(), width);
      await page.screenshot({
        path: `../../../../../../../../output/preview-device-menu-20261011/${theme}-${width}-samsung.png`,
      });
      expect(changes).toEqual([]);
      await page.getByTestId("studio-preset-galaxy-s20-ultra").click();
      expect(changes).toEqual([{ mode: "fixed", width: 412, height: 915 }]);
      await expect
        .element(page.getByTestId("studio-dimensions"))
        .toHaveTextContent("Galaxy S20 Ultra");
      await page.getByRole("button", { name: "Rotate preview", exact: true }).click();
      expect(changes.at(-1)).toEqual({ mode: "fixed", width: 915, height: 412 });
      await expect
        .element(page.getByTestId("studio-dimensions"))
        .toHaveTextContent("Galaxy S20 Ultra");
    });
  }

test("search matches brands, multiword device names and dimensions, and preserves app input", async () => {
  await render();
  await page.getByRole("textbox", { name: "Retained app draft" }).fill("keep this app input");
  await open();
  await page.getByTestId("studio-device-search").fill("Google 427");
  await expect.element(page.getByTestId("studio-preset-pixel-9-pro")).toBeVisible();
  await page.getByTestId("studio-preset-pixel-9-pro").click();
  expect(changes.at(-1)).toEqual({ mode: "fixed", width: 427, height: 952 });
  await expect
    .element(page.getByRole("textbox", { name: "Retained app draft" }))
    .toHaveValue("keep this app input");
  await open();
  await page.getByTestId("studio-device-search").fill("unfindable device");
  await expect
    .element(page.getByText("No matching sizes. Try a brand or dimension."))
    .toBeVisible();
  await page.getByTestId("studio-device-search").fill("");
  await expect.element(page.getByTestId("studio-type-foldables")).toBeVisible();
});

test("custom form retains drafts through Back and dismissal, validates, saves, reloads and removes", async () => {
  await render();
  await addSize();
  await page.getByTestId("studio-save-name").fill("My checkout kiosk");
  await page.getByTestId("studio-save-width").fill("720.5");
  await page.getByTestId("studio-save-height").fill("1080");
  await page.getByTestId("studio-save-size").click();
  await expect.element(page.getByRole("alert")).toHaveTextContent("160 to 3840");
  expect(changes).toEqual([]);
  await page.screenshot({
    path: "../../../../../../../../output/preview-device-menu-20261011/custom-error.png",
  });
  // The popover menu opens pages as flyouts (inline pages with a Back header are
  // sheet-only), so leaving the form means moving to another top-level row.
  await page.getByTestId("studio-type-phones").click();
  await page.getByTestId("studio-saved-sizes").click();
  await page.getByTestId("studio-add-size").click();
  await expect.element(page.getByTestId("studio-save-width")).toHaveValue("720.5");
  await userEvent.keyboard("{Escape}");
  await addSize();
  await expect.element(page.getByTestId("studio-save-name")).toHaveValue("My checkout kiosk");
  await page.getByTestId("studio-save-width").fill("720");
  await page.getByTestId("studio-save-size").click();
  expect(changes.at(-1)).toEqual({ mode: "fixed", width: 720, height: 1080 });
  await expect
    .element(page.getByTestId("studio-dimensions"))
    .toHaveTextContent("My checkout kiosk · 720×1080");
  const raw = fixture.storage.get("amble-preview-custom-sizes")!;
  flushSync(() => root.render(null));
  useCustomSizeStore.setState({ sizes: [] });
  await Promise.resolve();
  fixture.storage.set("amble-preview-custom-sizes", raw);
  await useCustomSizeStore.persist.rehydrate();
  await render(390);
  await open();
  await page.getByTestId("studio-saved-sizes").click();
  const id = useCustomSizeStore.getState().sizes[0].id;
  await page.getByTestId(`studio-saved-${id}`).click();
  expect(changes.at(-1)).toEqual({ mode: "fixed", width: 720, height: 1080 });
  await open();
  await page.getByTestId("studio-saved-sizes").click();
  await page.screenshot({
    path: "../../../../../../../../output/preview-device-menu-20261011/custom-saved-390.png",
  });
  const count = changes.length;
  await page.getByRole("button", { name: "Remove saved size My checkout kiosk" }).click();
  expect(useCustomSizeStore.getState().sizes).toEqual([]);
  expect(changes.length).toBe(count);
  await expect.element(page.getByText("No saved sizes yet")).toBeVisible();
});

test("another browser closes the menu and receives its own custom draft", async () => {
  await render();
  await addSize();
  await page.getByTestId("studio-save-name").fill("Only browser one");
  await render(1280, "dark", "browser-two");
  await expect.element(page.getByTestId("studio-save-name")).not.toBeInTheDocument();
  await addSize();
  await expect.element(page.getByTestId("studio-save-name")).toHaveValue("");
});

test("keyboard opens the picker, activates type and brand pages and selects a device", async () => {
  await render();
  (page.getByTestId("studio-dimensions").element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByTestId("studio-type-phones")).toBeVisible();
  await page.screenshot({
    path: "../../../../../../../../output/preview-device-menu-20261011/keyboard-root.png",
  });
  await userEvent.keyboard("{ArrowDown}{ArrowDown}");
  await expect
    .poll(() => document.activeElement?.getAttribute("data-testid"))
    .toBe("studio-type-phones");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByTestId("studio-brand-phones-Apple")).toBeVisible();
  await page.screenshot({
    path: "../../../../../../../../output/preview-device-menu-20261011/keyboard-brands.png",
  });
  // Flyouts focus their first item on open, so no Tab/Arrow hops to reach it.
  await expect
    .poll(() => document.activeElement?.getAttribute("data-testid"))
    .toBe("studio-brand-phones-Apple");
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByTestId("studio-preset-iphone-se")).toBeVisible();
  await page.screenshot({
    path: "../../../../../../../../output/preview-device-menu-20261011/keyboard-devices.png",
  });
  // Flyouts focus their first item on open, so no Tab/Arrow hops to reach it.
  await expect
    .poll(() => document.activeElement?.getAttribute("data-testid"))
    .toBe("studio-preset-iphone-se");
  await userEvent.keyboard("{Enter}");
  expect(changes.at(-1)).toEqual({ mode: "fixed", width: 375, height: 667 });
});
