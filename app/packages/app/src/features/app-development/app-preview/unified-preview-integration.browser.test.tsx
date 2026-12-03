import React, { act, useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { RetainedPanel, useRetainedPanelActive } from "@/components/retained-panel";
import { EditingTextInput } from "@/components/ui/text-input";
import { darkTheme as captureDarkTheme, lightTheme as captureLightTheme } from "@/styles/theme";
import { UnifiedPreviewFrame, unifiedPreviewLayoutTestId } from "./unified-preview";
import type { PreviewLayout } from "./unified-preview-state";

/**
 * Integration evidence for the one Preview entry's shared frame and launch switch.
 *
 * The two sides are tiny controlled inputs rather than a real browser guest or
 * simulator, because this file is about the frame those owners sit inside: which
 * side is mounted, which side is inactive, whether a draft survives a switch, and
 * that choosing a mode starts nothing. It is not evidence about a running script
 * or an installed device.
 */

const OUTPUT = "../../../../../../../output/preview-autostart-20261002/ui";

// The harness drives React directly, so act() must believe it owns an act scope.
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

const fixture = vi.hoisted(() => ({
  mode: "dark" as "dark" | "light",
  nativeSelected: false,
  parentActive: true,
  mounts: { script: 0, native: 0 },
  start: vi.fn(),
}));

// The shared config stubs Lucide; this page needs the shipped MonitorPlay and
// Smartphone icons so the assertions and captures show the real switch.
vi.mock("lucide-react-native", async (original) => {
  const stub = await original<Record<string, unknown>>();
  const names = { MonitorPlay: "monitor-play", Columns2: "columns-2", Smartphone: "smartphone" };
  const icons = await Promise.all(
    Object.entries(names).map(async ([name, file]) => {
      const icon = await vi.importActual<{ default: React.ElementType }>(
        `lucide-react-native/icons/${file}`,
      );
      return [name, icon.default];
    }),
  );
  return { ...stub, ...Object.fromEntries(icons) };
});
// Render the icons as real SVG geometry so a capture shows them.
vi.mock("react-native-svg", async () => {
  const { createElement } = await import("react");
  const host =
    (tag: string) =>
    ({ children, ...props }: React.PropsWithChildren<object>) =>
      createElement(tag, props, children);
  return {
    default: host("svg"),
    Svg: host("svg"),
    Path: host("path"),
    Rect: host("rect"),
    Line: host("line"),
    Polyline: host("polyline"),
    Circle: host("circle"),
  };
});
// The browser harness substitutes incomplete theme tokens; this file asserts the
// production palette, typography and control sizes.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: { breakpoint: "md" } }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (Component: React.ElementType, mapping?: (theme: unknown) => object) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

function rgb(hex: string): string {
  const value = hex.replace("#", "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((character) => character + character)
          .join("")
      : value;
  const channels = [0, 2, 4].map((offset) => Number.parseInt(full.slice(offset, offset + 2), 16));
  return `rgb(${channels.join(", ")})`;
}

/**
 * A controlled input per side, built on the shared editing surface. It reports
 * the retained-panel context so an inactive side is observable from inside, not
 * only by its container's styling.
 */
function Panel({ side, label }: { side: "script" | "native"; label: string }) {
  const active = useRetainedPanelActive();
  const [draft, setDraft] = useState("");
  useEffect(() => {
    fixture.mounts[side] += 1;
  }, [side]);
  return (
    <View testID={`${side}-side`}>
      <Text testID={`${side}-activity`}>{active ? "showing" : "paused"}</Text>
      <EditingTextInput
        accessibilityLabel={`${label} draft`}
        onChangeText={setDraft}
        testID={`${side}-draft`}
      />
      <Text testID={`${side}-draft-value`}>{draft}</Text>
      <Text accessibilityRole="button" onPress={fixture.start}>
        Start
      </Text>
    </View>
  );
}

function Host({ initialMode }: { initialMode?: PreviewLayout }) {
  const [mode, setMode] = useState<PreviewLayout>(initialMode ?? "script");
  const onModeChange = useCallback((next: PreviewLayout) => {
    // The owner only creates the Native side once the person asks for it.
    if (next !== "script") fixture.nativeSelected = true;
    setMode(next);
  }, []);
  const renderNative = useCallback(
    () => (fixture.nativeSelected ? <Panel side="native" label="Native" /> : null),
    [],
  );
  const renderScript = useCallback(() => <Panel side="script" label="Script" />, []);
  return (
    <UnifiedPreviewFrame
      layout={mode}
      onLayoutChange={onModeChange}
      renderNative={renderNative}
      renderScript={renderScript}
    />
  );
}

/** Wraps the frame in a parent panel so a hidden whole screen can be exercised. */
function Screen({ parentActive }: { parentActive: boolean }) {
  return (
    <RetainedPanel active={parentActive}>
      <Host />
    </RetainedPanel>
  );
}

function resetFixture(): void {
  fixture.mode = "dark";
  fixture.nativeSelected = false;
  fixture.parentActive = true;
  fixture.mounts.script = 0;
  fixture.mounts.native = 0;
  fixture.start.mockClear();
}

async function mountScreen(width: number, height = 640) {
  await page.viewport(width, height);
  const container = document.createElement("div");
  container.style.cssText = `display:flex;flex-direction:column;width:${width}px;height:${height}px`;
  document.body.append(container);
  const root = createRoot(container);
  const render = async (parentActive = fixture.parentActive) =>
    act(async () => root.render(<Screen parentActive={parentActive} />));
  await render();
  return { container, root, render };
}

/**
 * The two segments by their exact ids. A prefix selector also matches the switch
 * container itself, whose text is both labels joined.
 */
function segments(container: HTMLElement): HTMLElement[] {
  return (["script", "native"] as const).map(
    (mode) =>
      container.querySelector<HTMLElement>(`[data-testid="unified-preview-layout-${mode}"]`)!,
  );
}

/** Focuses a segment the way the keyboard would reach it, without activating it. */
async function focusSegment(container: HTMLElement, mode: "script" | "native") {
  const segment = container.querySelector<HTMLElement>(
    `[data-testid="unified-preview-layout-${mode}"]`,
  )!;
  await act(async () => {
    segment.focus();
  });
  expect(document.activeElement).toBe(segment);
}

function expectInBounds(container: HTMLElement, width: number): void {
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
    expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(width + 1);
    expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
  }
}

afterEach(() => {
  resetFixture();
  document.body.style.background = "";
  document.body.style.margin = "";
});

test.each([320, 1000])(
  "the themed launch switch shows real icons and stays in bounds at %ipx",
  async (width) => {
    resetFixture();
    const { container, root } = await mountScreen(width);
    try {
      for (const mode of ["dark", "light"] as const) {
        fixture.mode = mode;
        const theme = mode === "dark" ? captureDarkTheme : captureLightTheme;
        document.body.style.background = theme.colors.surface0;
        await act(async () => root.render(<Screen parentActive />));
        // The nav row is painted from the production palette, not the stub.
        const nav = container.querySelector<HTMLElement>('[data-testid="unified-preview-nav"]')!;
        expect(nav.style.backgroundColor).toBe(rgb(theme.colors.surface0));
        const [script, native] = segments(container);
        expect(script.textContent).toBe("Script");
        expect(native.textContent).toBe("Native");
        expect(script.getAttribute("aria-selected")).toBe("true");
        expect(native.getAttribute("aria-selected")).toBe("false");
        // Each segment carries a real icon with real geometry, not a stub glyph.
        for (const segment of [script, native]) {
          const icon = segment.querySelector<SVGGraphicsElement>("svg")!;
          expect(icon).toBeTruthy();
          expect(icon.getBoundingClientRect().width).toBeGreaterThan(0);
          expect(
            icon.querySelectorAll("path, rect, line, polyline, circle").length,
          ).toBeGreaterThan(0);
        }
        expectInBounds(container, width);
        await page.getByTestId(unifiedPreviewLayoutTestId("script")).unhover();
        await expect
          .poll(() => document.querySelector('[data-testid="preview-action-hint"]'))
          .toBeNull();
        await page.screenshot({ path: `${OUTPUT}/switch-integration-${width}-${mode}-script.png` });

        // Real interaction: choose Native, then capture the selected state.
        await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
        const [afterScript, afterNative] = segments(container);
        expect(afterScript.getAttribute("aria-selected")).toBe("false");
        expect(afterNative.getAttribute("aria-selected")).toBe("true");
        expectInBounds(container, width);
        await page.getByTestId(unifiedPreviewLayoutTestId("native")).unhover();
        await expect
          .poll(() => document.querySelector('[data-testid="preview-action-hint"]'))
          .toBeNull();
        await page.screenshot({ path: `${OUTPUT}/switch-integration-${width}-${mode}-native.png` });
        await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test("the switch is operable from the keyboard alone", async () => {
  resetFixture();
  const { container, root } = await mountScreen(1000);
  try {
    await focusSegment(container, "native");
    await userEvent.keyboard("{Enter}");
    expect(segments(container)[1]!.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('[data-testid="native-side"]')).toBeTruthy();

    await focusSegment(container, "script");
    await userEvent.keyboard("{Space}");
    expect(segments(container)[0]!.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('[data-testid="script-side"]')).toBeTruthy();

    // Activating the selected segment is inert, so it cannot churn state.
    await focusSegment(container, "script");
    await userEvent.keyboard("{Enter}");
    expect(segments(container)[0]!.getAttribute("aria-selected")).toBe("true");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("each side keeps its own draft across switches in both directions", async () => {
  resetFixture();
  const { container, root } = await mountScreen(1000);
  try {
    await page.getByTestId("script-draft").fill("script draft kept");
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    await page.getByTestId("native-draft").fill("native draft kept");
    await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
    expect(container.querySelector('[data-testid="script-draft-value"]')?.textContent).toBe(
      "script draft kept",
    );
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    expect(container.querySelector('[data-testid="native-draft-value"]')?.textContent).toBe(
      "native draft kept",
    );
    await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
    expect(container.querySelector('[data-testid="script-draft-value"]')?.textContent).toBe(
      "script draft kept",
    );
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("switching mounts each side exactly once", async () => {
  resetFixture();
  const { container, root } = await mountScreen(1000);
  try {
    expect(fixture.mounts.script).toBe(1);
    // The Native side does not exist until it is chosen.
    expect(fixture.mounts.native).toBe(0);
    expect(container.querySelector('[data-testid="native-side"]')).toBeNull();

    for (let round = 0; round < 3; round++) {
      await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
      await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
    }
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    expect(fixture.mounts.script).toBe(1);
    expect(fixture.mounts.native).toBe(1);
    // Both stay mounted across the whole sequence.
    expect(container.querySelector('[data-testid="script-side"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="native-side"]')).toBeTruthy();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("the hidden side is retained but inactive, and a hidden parent pauses it too", async () => {
  resetFixture();
  const { container, root, render } = await mountScreen(1000);
  try {
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    expect(container.querySelector('[data-testid="native-activity"]')?.textContent).toBe("showing");
    expect(container.querySelector('[data-testid="script-activity"]')?.textContent).toBe("paused");

    await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
    expect(container.querySelector('[data-testid="script-activity"]')?.textContent).toBe("showing");
    // Still mounted while hidden, not torn down.
    expect(container.querySelector('[data-testid="native-side"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="native-activity"]')?.textContent).toBe("paused");

    fixture.parentActive = false;
    await render(false);
    // A hidden parent inactivates both sides without unmounting either.
    expect(container.querySelector('[data-testid="script-activity"]')?.textContent).toBe("paused");
    expect(container.querySelector('[data-testid="native-activity"]')?.textContent).toBe("paused");
    expect(fixture.mounts.script).toBe(1);
    expect(fixture.mounts.native).toBe(1);

    fixture.parentActive = true;
    await render(true);
    expect(container.querySelector('[data-testid="script-activity"]')?.textContent).toBe("showing");
    expect(container.querySelector('[data-testid="native-activity"]')?.textContent).toBe("paused");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("choosing a mode never starts the app", async () => {
  resetFixture();
  const { container, root } = await mountScreen(1000);
  try {
    await page.getByTestId(unifiedPreviewLayoutTestId("native")).click();
    await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
    await focusSegment(container, "native");
    await userEvent.keyboard("{Enter}");
    await focusSegment(container, "script");
    await userEvent.keyboard("{Space}");
    expect(fixture.start).not.toHaveBeenCalled();

    // The explicit Start action on each side still works, so the check above is
    // not passing because the control is inert. Return to Script first so the
    // first Start in the document is the visible one.
    await page.getByTestId(unifiedPreviewLayoutTestId("script")).click();
    const visibleStart = container.querySelector<HTMLElement>(
      '[data-testid="script-side"] [role="button"]',
    )!;
    await page.elementLocator(visibleStart).click();
    expect(fixture.start).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
