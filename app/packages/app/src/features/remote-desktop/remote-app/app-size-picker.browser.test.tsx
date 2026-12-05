import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type { Theme } from "@/styles/theme";
import { AppSizePicker, type AppSizePickerProps, type AppSizeResult } from "./app-size-picker";

const fixture = vi.hoisted(() => ({ mode: "dark" as "dark" | "light" }));

vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => (key === "common.actions.close" ? "Close" : key) }),
}));

// Restore the shipped tokens and live breakpoint. The common browser adapter
// otherwise substitutes a light palette and never enters the compact sheet.
vi.mock("react-native-unistyles", async (importOriginal) => {
  const stub = await importOriginal<object>();
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  const runtime = () => ({
    width: window.innerWidth,
    height: window.innerHeight,
    breakpoint: window.innerWidth < 720 ? "xs" : "md",
  });
  return {
    ...stub,
    useUnistyles: () => ({ theme: current(), rt: runtime() }),
    StyleSheet: {
      ...NativeStyleSheet,
      create: (styles: object | ((theme: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key) => {
              const sheet = typeof styles === "function" ? styles(current()) : styles;
              return (sheet as Record<string | symbol, unknown>)[key];
            },
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: Theme) => object) =>
      function Themed({ uniProps, ...componentProps }: { uniProps?: (theme: Theme) => object }) {
        return React.createElement(Component, {
          ...componentProps,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

// Only the native bottom-sheet presenter is a DOM adapter. AdaptiveModalSheet,
// its header/footer/scrolling, form fields, buttons, and size picker remain real.
vi.mock("@gorhom/bottom-sheet", async () => {
  const { forwardRef, useImperativeHandle, useState } = await import("react");
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const shared = (value: unknown) => ({ get: () => value });
  const BottomSheetModal = forwardRef<
    { present(): void; dismiss(): void },
    { children?: React.ReactNode }
  >(function BottomSheetModal({ children }, ref) {
    const [open, setOpen] = useState(false);
    useImperativeHandle(
      ref,
      () => ({ present: () => setOpen(true), dismiss: () => setOpen(false) }),
      [],
    );
    if (!open) return null;
    const theme = fixture.mode === "dark" ? darkTheme : lightTheme;
    return React.createElement(
      "div",
      {
        "data-testid": "compact-sheet-shell",
        style: {
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          height: "80%",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          background: theme.colors.surface0,
          borderTopLeftRadius: theme.borderRadius["2xl"],
          borderTopRightRadius: theme.borderRadius["2xl"],
        },
      },
      children,
    );
  });
  return {
    BottomSheetModal,
    useBottomSheetModal: () => ({ dismissAll: vi.fn() }),
    BottomSheetModalProvider: ({ children }: { children?: React.ReactNode }) => children,
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ({ children }: { children?: React.ReactNode }) => children,
    BottomSheetView: ({ children }: { children?: React.ReactNode }) => children,
    BottomSheetTextInput: () => null,
    BottomSheetHandle: () => null,
    useBottomSheet: () => ({ close: vi.fn() }),
    useBottomSheetGestureHandlers: () => ({}),
    BottomSheetModalInternalProvider: ({ children }: { children?: React.ReactNode }) => children,
    INITIAL_CONTAINER_LAYOUT: { height: 0, offset: { top: 0, bottom: 0, left: 0, right: 0 } },
    useBottomSheetModalInternal: () => ({
      hostName: "stub",
      containerLayoutState: shared({ height: 0, offset: { top: 0, bottom: 0, left: 0, right: 0 } }),
      mountSheet: () => undefined,
      unmountSheet: () => undefined,
      willUnmountSheet: () => undefined,
    }),
    KEYBOARD_STATUS: { SHOWN: "SHOWN" },
    useBottomSheetInternal: () => ({
      animatedDetentsState: shared({ detents: [Math.round(window.innerHeight * 0.2)] }),
      animatedKeyboardState: shared({ heightWithinContainer: 0, status: "HIDDEN" }),
      animatedLayoutState: shared({ containerHeight: window.innerHeight, handleHeight: 0 }),
      animatedPosition: shared(Math.round(window.innerHeight * 0.2)),
    }),
  };
});

vi.mock("react-native-reanimated", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-reanimated")>();
  const { View } = await import("react-native");
  return {
    ...actual,
    default: { ...actual.default, View },
    useAnimatedStyle: (style: () => object) => style(),
    useDerivedValue: (value: () => unknown) => ({ value: value() }),
    withTiming: (value: unknown) => value,
  };
});

const SAFE_SIZE = { width: 390, height: 746 };
const FULL_SIZE = { width: 390, height: 844 };
const OUT = "../../../../../../../output/remote-app-size";
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  fixture.mode = "dark";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1280, 800);
  document.body.style.margin = "0";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function props(overrides: Partial<AppSizePickerProps> = {}): AppSizePickerProps {
  return {
    visible: true,
    onClose: vi.fn(),
    scopeKey: "computer/source/session-1",
    safeSize: SAFE_SIZE,
    fullSize: FULL_SIZE,
    onApply: vi.fn(async (): Promise<AppSizeResult> => ({ status: "applied", ...SAFE_SIZE })),
    ...overrides,
  };
}

async function renderPicker(current: AppSizePickerProps) {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  document.body.style.background = (
    fixture.mode === "dark" ? darkTheme : lightTheme
  ).colors.background;
  await act(async () => root.render(<AppSizePicker {...current} />));
}

describe("app size picker interactions", () => {
  it("retains a working model after React replays its mount effects", async () => {
    const current = props();
    await act(async () =>
      root.render(
        <React.StrictMode>
          <AppSizePicker {...current} />
        </React.StrictMode>,
      ),
    );
    await page.getByRole("button", { name: "720p", exact: true }).click();
    await expect.element(page.getByTestId("app-size-requested")).toHaveTextContent("720 × 1280");
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(current.onApply).toHaveBeenCalledWith({ kind: "resize", width: 720, height: 1280 });
  });

  it("requires Apply, distinguishes usable and full screen size, and reports host confirmation", async () => {
    const onApply = vi.fn(
      async (): Promise<AppSizeResult> => ({
        status: "applied",
        width: 480,
        height: 844,
      }),
    );
    await renderPicker(props({ onApply }));
    await expect
      .element(page.getByTestId("app-size-option-safe"))
      .toHaveAttribute("aria-selected", "true");
    await expect.element(page.getByTestId("app-size-requested")).toHaveTextContent("390 × 746");
    await page.getByRole("button", { name: "Full", exact: true }).click();
    await expect.element(page.getByTestId("app-size-requested")).toHaveTextContent("390 × 844");
    expect(onApply).not.toHaveBeenCalled();
    await expect.element(page.getByTestId("app-size-confirmed")).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(onApply).toHaveBeenCalledWith({ kind: "resize", width: 390, height: 844 });
    await expect.element(page.getByTestId("app-size-confirmed")).toHaveTextContent("480 × 844");
    await expect.element(page.getByTestId("app-size-requested")).toHaveTextContent("390 × 844");
    await page.getByRole("button", { name: "Restore original size", exact: true }).click();
    expect(onApply).toHaveBeenLastCalledWith({ kind: "restore" });
    await expect
      .element(page.getByTestId("app-size-confirmed"))
      .toHaveTextContent("Restored on computer");
  });

  it("retains unfinished custom edits across options and closing, and never submits the old valid value", async () => {
    const current = props();
    current.onClose = () => {
      void renderPicker({ ...current, visible: false });
    };
    await renderPicker(current);
    await page.getByRole("button", { name: "Custom", exact: true }).click();
    await page.getByTestId("app-size-width").fill("420");
    await page.getByTestId("app-size-width").fill("420.");
    await expect
      .element(page.getByRole("button", { name: "Apply size", exact: true }))
      .toBeDisabled();
    await expect
      .element(page.getByTestId("app-size-width-field-error"))
      .toHaveTextContent("160 to 7680");
    await page.getByRole("button", { name: "720p", exact: true }).click();
    await page.getByRole("button", { name: "Custom", exact: true }).click();
    await expect.element(page.getByTestId("app-size-width")).toHaveValue("420.");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect.element(page.getByTestId("app-size-picker")).not.toBeInTheDocument();
    await renderPicker(current);
    await expect.element(page.getByTestId("app-size-width")).toHaveValue("420.");
    expect(current.onApply).not.toHaveBeenCalled();
    await page.getByTestId("app-size-width").fill("420");
    await page.getByTestId("app-size-height").fill("900");
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    expect(current.onApply).toHaveBeenCalledWith({ kind: "resize", width: 420, height: 900 });
  });

  it("blocks both actions while waiting and keeps a denied response unconfirmed", async () => {
    let resolve!: (result: AppSizeResult) => void;
    const onApply = vi.fn(
      () =>
        new Promise<AppSizeResult>((done) => {
          resolve = done;
        }),
    );
    await renderPicker(props({ onApply }));
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    await expect.element(page.getByTestId("app-size-apply")).toBeDisabled();
    await expect.element(page.getByTestId("app-size-restore")).toBeDisabled();
    await expect.element(page.getByTestId("app-size-apply")).toHaveTextContent("Applying...");
    await act(async () => resolve({ status: "denied", code: "STREAM_RESIZE_UNSUPPORTED" }));
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("does not support changing the app size");
    await expect.element(page.getByTestId("app-size-confirmed")).not.toBeInTheDocument();
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it("explains view-only access and immediately disables both actions", async () => {
    const current = props();
    await renderPicker(current);
    await renderPicker({
      ...current,
      disabledReason: "View-only access. Control access is required to change the app size.",
    });
    await expect.element(page.getByRole("alert")).toHaveTextContent("View-only access");
    await expect.element(page.getByTestId("app-size-apply")).toBeDisabled();
    await expect.element(page.getByTestId("app-size-restore")).toBeDisabled();
    expect(current.onApply).not.toHaveBeenCalled();
  });

  it("ignores the old host result after switching session and after unmount", async () => {
    let resolveOld!: (result: AppSizeResult) => void;
    const onApply = vi.fn(
      () =>
        new Promise<AppSizeResult>((done) => {
          resolveOld = done;
        }),
    );
    const current = props({ onApply });
    await renderPicker(current);
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    await renderPicker({ ...current, scopeKey: "computer/source/session-2" });
    await act(async () => resolveOld({ status: "applied", width: 777, height: 888 }));
    await expect.element(page.getByTestId("app-size-confirmed")).not.toBeInTheDocument();
    await expect.element(page.getByTestId("app-size-apply")).toBeEnabled();
    await page.getByRole("button", { name: "Apply size", exact: true }).click();
    await act(async () => root.render(null));
    await act(async () => resolveOld({ status: "applied", width: 999, height: 888 }));
    await renderPicker({ ...current, scopeKey: "computer/source/session-3" });
    await expect.element(page.getByTestId("app-size-confirmed")).not.toBeInTheDocument();
  });
});

for (const mode of ["dark", "light"] as const) {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ] as const) {
    it(`keeps every choice and the custom form readable at ${width} in ${mode}`, async () => {
      fixture.mode = mode;
      await page.viewport(width, height);
      const onApply = vi.fn(
        async (): Promise<AppSizeResult> => ({
          status: "applied",
          width: 480,
          height: 844,
        }),
      );
      await renderPicker(props({ onApply }));
      for (const label of ["360p", "720p", "1080p", "4K", "Safe Area", "Full", "Custom"]) {
        const choice = page.getByRole("button", { name: label, exact: true });
        await expect.element(choice).toBeVisible();
        const bounds = choice.element().getBoundingClientRect();
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(width);
      }
      await page.getByRole("button", { name: "Custom", exact: true }).click();
      await page.getByTestId("app-size-width").fill("390");
      await page.getByTestId("app-size-height").fill("844");
      await page.getByRole("button", { name: "Apply size", exact: true }).click();
      await expect.element(page.getByTestId("app-size-confirmed")).toHaveTextContent("480 × 844");
      for (const id of [
        "app-size-width",
        "app-size-height",
        "app-size-apply",
        "app-size-restore",
      ]) {
        const control = page.getByTestId(id);
        await expect.element(control).toBeVisible();
        const bounds = control.element().getBoundingClientRect();
        expect(bounds.right).toBeLessThanOrEqual(width);
        expect(bounds.bottom).toBeLessThanOrEqual(height);
      }
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `${OUT}/custom-${mode}-${width}.png` });
      await page.getByTestId("app-size-width").fill("159");
      await expect.element(page.getByTestId("app-size-width-field-error")).toBeVisible();
      await page.screenshot({ path: `${OUT}/invalid-${mode}-${width}.png` });
    });
  }
}
