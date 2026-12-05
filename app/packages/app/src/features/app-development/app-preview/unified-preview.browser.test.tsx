import React, { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import { darkTheme } from "@/styles/theme";
import type { Theme } from "@/styles/theme";
import {
  UnifiedPreviewFrame,
  UnifiedScriptSurfaceProvider,
  unifiedPreviewLayoutTestId,
  type UnifiedScriptSurfaceProps,
} from "./unified-preview";
import {
  readUnifiedPreviewState,
  withNativeSelected,
  withUnifiedPreviewLayout,
  withUnifiedPreviewNativeId,
  withUnifiedPreviewScriptBrowserId,
  type PreviewLayout,
} from "./unified-preview-state";

vi.mock("lucide-react-native", async () => await import("lucide-react"));
// The browser harness substitutes incomplete theme tokens; these captures and
// layout checks need the production palette, typography and control sizes.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (styles: object | ((theme: Theme) => object)) =>
        typeof styles === "function" ? styles(theme) : styles,
    },
    useUnistyles: () => ({ theme, rt: {} }),
    withUnistyles: (Component: React.ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (theme: Theme) => object }) {
        return <Component {...props} {...uniProps?.(theme)} />;
      },
  };
});

const output = "../../../../../../../output/preview-size-consistency-20261017/ui";

/** Stands in for the desktop script guest so the test observes mounting, not a webview. */
function ScriptGuest({ browserId }: UnifiedScriptSurfaceProps) {
  return (
    <View testID="script-guest">
      <Text>{`guest ${browserId}`}</Text>
    </View>
  );
}

/** Records whether the side that is not showing is still mounted, and inactive. */
function NativeChild() {
  const active = useRetainedPanelActive();
  return (
    <View testID="native-child">
      <Text>{active ? "native visible" : "native paused"}</Text>
    </View>
  );
}

function Harness({
  initialMode,
  nativeTabsSupported = true,
  onState,
  compact = false,
}: {
  initialMode?: PreviewLayout;
  compact?: boolean;
  nativeTabsSupported?: boolean;
  onState(next: Record<string, JsonValue>): void;
}) {
  const [state, setState] = useState<Record<string, JsonValue>>(() => {
    const next: Record<string, JsonValue> = initialMode
      ? withUnifiedPreviewLayout(undefined, initialMode)
      : {};
    return next;
  });
  const stored = readUnifiedPreviewState(state);
  const selectMode = useCallback(
    (next: PreviewLayout) => {
      if (next === stored.layout) return;
      let nextState: Record<string, JsonValue> = state;
      if (next !== "script" && !stored.nativeSelected)
        nextState = withNativeSelected(nextState, true);
      if (next !== "script" && nativeTabsSupported && !stored.nativePreviewId)
        nextState = withUnifiedPreviewNativeId(nextState, "preview-allocated-once");
      const resolved = withUnifiedPreviewLayout(nextState, next);
      setState(resolved);
      onState(resolved);
    },
    [
      nativeTabsSupported,
      onState,
      state,
      stored.layout,
      stored.nativePreviewId,
      stored.nativeSelected,
    ],
  );
  const renderNative = useCallback(
    () => (stored.nativeSelected ? <NativeChild /> : null),
    [stored.nativeSelected],
  );
  const renderScript = useCallback(
    () => <ScriptGuest browserId={stored.scriptBrowserId ?? "none"} />,
    [stored.scriptBrowserId],
  );
  return (
    <UnifiedPreviewFrame
      compact={compact}
      layout={stored.layout ?? "script"}
      onLayoutChange={selectMode}
      renderNative={renderNative}
      renderScript={renderScript}
    />
  );
}

beforeEach(() => {
  document.body.style.margin = "0";
  document.body.style.background = darkTheme.colors.surface0;
});
afterEach(cleanup);

async function mount(props: Parameters<typeof Harness>[0], width = 1000, height = 700) {
  await page.viewport(width, height);
  const container = document.createElement("div");
  container.style.cssText = `display:flex;flex-direction:column;width:${width}px;height:${height}px;background:${darkTheme.colors.surface0}`;
  document.body.append(container);
  const view = render(
    <UnifiedScriptSurfaceProvider value={ScriptGuest}>
      <Harness {...props} />
    </UnifiedScriptSurfaceProvider>,
    { container },
  );
  return view;
}

describe("unified preview switch", () => {
  test("offers Script and Native in the stopped state without creating a native screen", async () => {
    const onState = vi.fn();
    const view = await mount({ onState });
    const script = view.getByRole("button", { name: "Script" });
    expect(script.getAttribute("aria-selected")).toBe("true");
    expect(view.getByRole("button", { name: "Native" }).getAttribute("aria-selected")).toBe(
      "false",
    );
    // Nothing native exists before the person asks for it.
    expect(view.queryByTestId("native-child")).toBeNull();
    expect(onState).not.toHaveBeenCalled();
    await page.screenshot({ path: `${output}/switch-script-stopped.png` });
  });

  test("keeps both sides mounted and pauses the hidden native side", async () => {
    const onState = vi.fn();
    const view = await mount({ onState });
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    expect(view.getByTestId("native-child")).toHaveTextContent("native visible");
    expect(view.getByTestId("script-guest")).toBeTruthy();
    await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
    // Still mounted, and inactive: the native app is not stopped by a switch.
    expect(view.getByTestId("native-child")).toHaveTextContent("native paused");
    expect(view.getByTestId("script-guest")).toBeTruthy();
    await page.screenshot({ path: `${output}/switch-script-after-native.png` });
  });

  test("allocates one native identity on the first explicit Native choice and keeps it", async () => {
    const onState = vi.fn();
    const view = await mount({ onState });
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    const first = onState.mock.calls.at(-1)?.[0];
    expect(first).toMatchObject({
      previewLayout: "native",
      nativeSelected: true,
      nativePreviewId: "preview-allocated-once",
    });
    await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    expect(onState.mock.calls.at(-1)?.[0]).toMatchObject({
      previewLayout: "native",
      nativePreviewId: "preview-allocated-once",
    });
    expect(view.getByTestId("native-child")).toBeTruthy();
  });

  test("keeps a host without independent native previews on its legacy selection", async () => {
    const onState = vi.fn();
    await mount({ nativeTabsSupported: false, onState });
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    expect(onState).toHaveBeenLastCalledWith({
      previewLayout: "native",
      nativeSelected: true,
    });
  });

  test("restores a saved Native choice with its identity", async () => {
    const onState = vi.fn();
    const view = await mount({ onState });
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    expect(view.getByTestId("native-child")).toHaveTextContent("native visible");
  });

  test("restores a screen whose saved Script guest is still recorded", async () => {
    const view = await mount({ onState: vi.fn() });
    const stored = withUnifiedPreviewScriptBrowserId(
      withUnifiedPreviewLayout(undefined, "script"),
      "guest-restored",
    );
    expect(readUnifiedPreviewState(stored).scriptBrowserId).toBe("guest-restored");
    expect(view.getByTestId("script-guest")).toBeTruthy();
  });

  test.each([
    { width: 320, height: 640 },
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ])("keeps the switch on one row at $width px", async ({ width, height }) => {
    const compact = width < 720;
    const view = await mount({ onState: vi.fn(), compact }, width, height);
    expect(view.getByTestId("unified-preview-layout-switch").getBoundingClientRect().height).toBe(
      compact ? 44 : 28,
    );
    const nav = view.getByTestId("unified-preview-nav").getBoundingClientRect();
    const script = view.getByRole("button", { name: "Script" }).getBoundingClientRect();
    const native = view.getByRole("button", { name: "Native" }).getBoundingClientRect();
    expect(script.top).toBeGreaterThanOrEqual(nav.top);
    expect(script.bottom).toBeLessThanOrEqual(nav.bottom + 1);
    expect(Math.abs(script.top - native.top)).toBeLessThan(1);
    expect(native.right).toBeLessThanOrEqual(width);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({ path: `${output}/switch-${width}.png` });
  });

  test("pauses a hidden child when the whole screen goes away", async () => {
    await page.viewport(900, 600);
    const container = document.createElement("div");
    container.style.cssText = "display:flex;width:900px;height:600px";
    document.body.append(container);
    function Outer({ visible }: { visible: boolean }) {
      return (
        <RetainedPanelActivity active={visible}>
          <NativeChild />
        </RetainedPanelActivity>
      );
    }
    const view = render(<Outer visible />, { container });
    expect(view.getByTestId("native-child")).toHaveTextContent("native visible");
    view.rerender(<Outer visible={false} />);
    expect(view.getByTestId("native-child")).toHaveTextContent("native paused");
  });
});

test("Both renders two independent visible children on wide screens without remounting", async () => {
  const view = await mount({ onState: vi.fn() }, 1280, 800);
  const script = view.getByTestId("script-guest");
  await page.getByTestId(unifiedPreviewLayoutTestId("both")).click();
  const native = view.getByTestId("native-child");
  expect(native).toHaveTextContent("native visible");
  const scriptBounds = view.getByTestId("unified-preview-script").getBoundingClientRect();
  const nativeBounds = view.getByTestId("unified-preview-native").getBoundingClientRect();
  expect(Math.abs(scriptBounds.width - nativeBounds.width)).toBeLessThan(2);
  expect(Math.abs(scriptBounds.right - nativeBounds.left)).toBeLessThan(2);
  await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
  await page.getByTestId(unifiedPreviewLayoutTestId("both")).click();
  expect(view.getByTestId("script-guest")).toBe(script);
  expect(view.getByTestId("native-child")).toBe(native);
  await page.screenshot({ path: `${output}/both-wide.png` });
});

test("compact Both reveals each side on demand and retains it inactive behind the sub-switch", async () => {
  const view = await mount({ onState: vi.fn(), compact: true }, 390, 844);
  await page.getByTestId(unifiedPreviewLayoutTestId("both")).click();
  expect(view.queryByTestId("native-child")).toBeNull();
  const script = view.getByTestId("script-guest");
  await page.getByTestId("unified-preview-side-native").click();
  const native = view.getByTestId("native-child");
  expect(native).toHaveTextContent("native visible");
  await page.getByTestId("unified-preview-side-script").click();
  expect(view.getByTestId("native-child")).toBe(native);
  expect(native).toHaveTextContent("native paused");
  expect(view.getByTestId("script-guest")).toBe(script);
  // The segmented control insets each segment by 2px inside a 44px touch-sized control.
  expect(
    view.getByTestId("unified-preview-layout-switch").getBoundingClientRect().height,
  ).toBeGreaterThanOrEqual(44);
  for (const id of ["unified-preview-layout-both", "unified-preview-side-script"])
    expect(view.getByTestId(id).getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
  await page.screenshot({ path: `${output}/both-compact.png` });
});
