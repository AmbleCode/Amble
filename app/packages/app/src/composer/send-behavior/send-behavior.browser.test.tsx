import { createElement, act, useMemo, useState, type ElementType, type CSSProperties } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { useWindowDimensions, StyleSheet as NativeStyleSheet } from "react-native";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { SEND_BEHAVIOR_OPTIONS, SendBehaviorSelector } from "./index";
import { useSendBehaviorToolbarPlacement } from "./use-toolbar-placement.web";
import { en } from "@/features/navigation/i18n-overlay/locales/en";
import type { Theme } from "@/styles/theme";
import type { SendBehavior } from "@/hooks/use-settings";
const fixture = vi.hoisted(() => ({ dark: true, uiBase: null as number | null }));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-i18next", async () => {
  const { en: strings } = await import("@/features/navigation/i18n-overlay/locales/en");
  const send = strings.settings.general.defaultSend;
  const labels: Record<string, string> = Object.fromEntries([
    ["settings.general.defaultSend.label", send.label],
    ...Object.entries(send.options).map(([key, label]) => [
      `settings.general.defaultSend.options.${key}`,
      label,
    ]),
    ...Object.entries(send.descriptions).map(([key, label]) => [
      `settings.general.defaultSend.descriptions.${key}`,
      label,
    ]),
  ]);
  return { useTranslation: () => ({ t: (key: string) => labels[key] ?? key }) };
});
// These checks measure the drawn glyph and its stroke, which the shared stub does not have.
vi.mock("lucide-react-native/icons/compass", async () => ({
  default: (await import("lucide-react")).Compass,
}));
vi.mock("lucide-react-native/icons/list-plus", async () => ({
  default: (await import("lucide-react")).ListPlus,
}));
vi.mock("lucide-react-native/icons/octagon-x", async () => ({
  default: (await import("lucide-react")).OctagonX,
}));
vi.mock("react-native-svg", () => ({
  default: (props: object) => createElement("svg", props),
  Svg: (props: object) => createElement("svg", props),
  Path: (props: object) => createElement("path", props),
  Circle: (props: object) => createElement("circle", props),
  Line: (props: object) => createElement("line", props),
  Polyline: (props: object) => createElement("polyline", props),
  Polygon: (props: object) => createElement("polygon", props),
  Rect: (props: object) => createElement("rect", props),
}));
vi.mock("@/constants/platform", async () => ({
  ...(await vi.importActual("@/constants/platform")),
  isWeb: true,
  isNative: false,
  getIsElectron: () => true,
}));
vi.mock("react-native-unistyles", async () => {
  const { lightTheme, darkTheme, FONT_SIZE } = await import("@/styles/theme");
  // Mirrors appearance/apply.ts scaleFontSize: the UI ramp scales from the authored ramp
  // by uiBaseFontSize / FONT_SIZE.base and rounds; content and code stay independent.
  const scaled = (base: Theme) => {
    if (fixture.uiBase === null) return base;
    const r = fixture.uiBase / FONT_SIZE.base;
    const fontSize = { ...base.fontSize };
    for (const key of ["sm", "base", "lg", "xl", "2xl", "3xl", "4xl"] as const)
      fontSize[key] = Math.round(FONT_SIZE[key] * r);
    return { ...base, fontSize };
  };
  const theme = () => scaled(fixture.dark ? darkTheme : lightTheme);
  return {
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: useWindowDimensions().width < 600 ? "xs" : "lg" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    withUnistyles: (Component: ElementType, mapping?: (value: Theme) => object) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: Theme) => object }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(theme()),
          ...uniProps?.(theme()),
        });
      },
    StyleSheet: {
      absoluteFill: NativeStyleSheet.absoluteFill,
      create: (styles: object | ((value: Theme) => object)) =>
        new Proxy(
          {},
          {
            get: (_target, key) =>
              (
                NativeStyleSheet.create(
                  typeof styles === "function" ? styles(theme()) : styles,
                ) as Record<string, unknown>
              )[String(key)],
          },
        ),
    },
  };
});

function Harness({
  presentation = "legacy",
  disabled = false,
}: {
  presentation?: "legacy" | "inline" | "menu";
  disabled?: boolean;
}) {
  const [value, setValue] = useState<SendBehavior>("steer");
  return (
    <SendBehaviorSelector
      value={value}
      onChange={setValue}
      presentation={presentation}
      disabled={disabled}
    />
  );
}

test.each([1100, 390, 320])(
  "expands three inline icons at %s px and collapses after selecting",
  async (width) => {
    await page.viewport(width, 700);
    const container = document.createElement("div");
    container.style.display = "flex";
    container.style.justifyContent = "flex-end";
    document.body.appendChild(container);
    const root = createRegistriesRoot(container);
    try {
      act(() => root.render(<Harness />));
      const selector = container.querySelector('[data-testid="composer-send-behavior"]')!;
      const initial = selector.getBoundingClientRect();
      const initialButton = selector.querySelector('[role="button"]');
      await page.getByTestId("composer-send-behavior-overflow").click();
      await expect.element(page.getByTestId("send-behavior-queue")).toBeVisible();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      const options = [...selector.querySelectorAll('[role="button"]')];
      expect(options).toHaveLength(3);
      const rects = options.map((option) => option.getBoundingClientRect());
      expect(selector.getBoundingClientRect().width).toBeGreaterThan(initial.width);
      for (let i = 0; i < rects.length; i++) {
        expect(rects[i].y).toBe(rects[0].y);
        if (i > 0) expect(rects[i].left).toBeGreaterThanOrEqual(rects[i - 1].right);
        expect(options[i].querySelector("svg")).not.toBeNull();
      }
      expect(options[1].getAttribute("aria-selected")).toBe("true");
      expect(options[1]).toBe(initialButton);
      await page.getByTestId("send-behavior-queue").click();
      await expect.element(page.getByTestId("send-behavior-queue")).not.toBeInTheDocument();
      expect(selector.querySelector('[role="button"]')).toBe(options[2]);
      expect(document.activeElement).toBe(options[2]);
      expect(container.querySelector("button")?.getAttribute("aria-label")).toContain("Queue");
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  },
);

test("each mode icon has its name and description on hover and keyboard focus", async () => {
  await page.viewport(1100, 700);
  const container = document.createElement("div");
  container.style.padding = "100px";
  const away = document.createElement("div");
  away.dataset.testid = "tooltip-away";
  away.style.height = "40px";
  document.body.append(container, away);
  const root = createRegistriesRoot(container);
  try {
    act(() => root.render(<Harness />));
    const trigger = page.getByTestId("composer-send-behavior-overflow");
    await trigger.hover();
    await expect.element(page.getByTestId("send-behavior-steer-tooltip")).toBeVisible();
    await expect
      .element(page.getByTestId("send-behavior-steer-tooltip"))
      .toHaveTextContent(en.settings.general.defaultSend.descriptions.steer);
    await page.getByTestId("tooltip-away").hover();
    await trigger.click();
    for (const option of SEND_BEHAVIOR_OPTIONS) {
      const tooltip = page.getByTestId(`${option.testID}-tooltip`);
      await page.getByTestId(option.testID).hover();
      await expect.element(tooltip).toBeVisible();
      await expect
        .element(tooltip)
        .toHaveTextContent(en.settings.general.defaultSend.options[option.value]);
      await expect
        .element(tooltip)
        .toHaveTextContent(en.settings.general.defaultSend.descriptions[option.value]);
      await page.getByTestId("tooltip-away").hover();
      await expect.element(tooltip).not.toBeInTheDocument();
    }
    // Steer retains focus when expansion inserts the other options around it.
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    for (let i = 0; i < SEND_BEHAVIOR_OPTIONS.length; i++) {
      const option = SEND_BEHAVIOR_OPTIONS[i];
      expect(document.activeElement).toBe(page.getByTestId(option.testID).element());
      await expect.element(page.getByTestId(`${option.testID}-tooltip`)).toBeVisible();
      if (i < SEND_BEHAVIOR_OPTIONS.length - 1) await userEvent.keyboard("{Tab}");
    }
  } finally {
    act(() => root.unmount());
    container.remove();
    away.remove();
  }
});

test.each([true, false])(
  "inline icon radios are horizontal, readable and keyboard accessible (dark: %s)",
  async (dark) => {
    fixture.dark = dark;
    const container = document.createElement("div");
    container.style.display = "flex";
    document.body.append(container);
    const root = createRegistriesRoot(container);
    try {
      act(() => root.render(<Harness presentation="inline" />));
      const group = page.getByRole("radiogroup", { name: en.settings.general.defaultSend.label });
      await expect.element(group).toBeVisible();
      const options = [...container.querySelectorAll<HTMLElement>('[role="radio"]')];
      const bounds = options.map((option) => option.getBoundingClientRect());
      expect(bounds).toHaveLength(3);
      expect(group.element().getBoundingClientRect().width).toBe(92);
      for (let index = 0; index < options.length; index++) {
        expect(bounds[index].height).toBe(28);
        expect(bounds[index].width).toBe(28);
        expect(bounds[index].y).toBe(bounds[0].y);
        if (index > 0) expect(bounds[index].left).toBe(bounds[index - 1].right + 4);
        const icon = options[index].querySelector("svg")!;
        expect(icon.getBoundingClientRect().width).toBe(16);
        expect(options[index].textContent).toBe("");
        const tooltip = page.getByTestId(SEND_BEHAVIOR_OPTIONS[index].testID + "-inline-tooltip");
        await page.getByTestId(SEND_BEHAVIOR_OPTIONS[index].testID + "-radio").hover();
        await expect.element(tooltip).toBeVisible();
        await expect
          .element(tooltip)
          .toHaveTextContent(
            en.settings.general.defaultSend.options[SEND_BEHAVIOR_OPTIONS[index].value],
          );
      }
      const { darkTheme, lightTheme } = await import("@/styles/theme");
      const theme = dark ? darkTheme : lightTheme;
      expect(options[1].querySelector("svg")!.getAttribute("stroke")).toBe(
        theme.colors.accentBright,
      );
      expect(options[0].querySelector("svg")!.getAttribute("stroke")).toBe(
        theme.colors.foregroundMuted,
      );
      await page.getByTestId("send-behavior-interrupt-radio").hover();
      expect(getComputedStyle(options[1]).borderColor).toBe(
        getComputedStyle(options[2]).borderColor,
      );
      expect(getComputedStyle(options[1]).backgroundColor).toBe(
        getComputedStyle(options[2]).backgroundColor,
      );
      expect(options[1].querySelector("svg")!.getAttribute("stroke-width")).toBe("2.5");
      expect(options[2].querySelector("svg")!.getAttribute("stroke-width")).toBe("2");
      expect(options.map((option) => option.tabIndex)).toEqual([-1, 0, -1]);
      options[1].focus();
      await expect.element(page.getByTestId("send-behavior-steer-inline-tooltip")).toBeVisible();
      await userEvent.keyboard("{ArrowRight}");
      await expect.element(page.getByRole("radio", { name: "Queue", exact: true })).toBeChecked();
      expect(document.activeElement).toBe(options[2]);
      await userEvent.keyboard("{ArrowRight}");
      await expect
        .element(page.getByRole("radio", { name: "Interrupt", exact: true }))
        .toBeChecked();
      await userEvent.keyboard("{End}");
      expect(document.activeElement).toBe(options[2]);
      await userEvent.keyboard("{Home}");
      expect(document.activeElement).toBe(options[0]);
      await userEvent.keyboard("{ArrowLeft}");
      expect(document.activeElement).toBe(options[2]);
      act(() => root.render(<Harness presentation="inline" disabled />));
      expect(options.every((option) => option.tabIndex === -1)).toBe(true);
      await expect.element(page.getByRole("radio", { name: "Queue", exact: true })).toBeDisabled();
    } finally {
      fixture.dark = true;
      act(() => root.unmount());
      container.remove();
    }
  },
);

const placementEditorStyle = { height: 48 };
const placementModelStyle = { width: 260, height: 28 };
const placementSendStyle = { width: 90, height: 28 };
const placementRightStyle = { display: "flex", gap: 4 };
const menuMeasureStyle = { position: "absolute", width: 28, height: 28, bottom: 0 } as const;
const placementBarStyle = {
  display: "flex",
  justifyContent: "space-between",
  position: "relative",
} as const;
function PlacementHarness({ width, sending = false }: { width: number; sending?: boolean }) {
  const placement = useSendBehaviorToolbarPlacement(true);
  const containerStyle = useMemo<CSSProperties>(
    () => ({ width, display: "flex", flexDirection: "column", gap: 12 }),
    [width],
  );
  const candidateStyle = useMemo<CSSProperties>(
    () => ({
      position: "absolute",
      bottom: 0,
      right: placement.right,
      visibility: placement.placement === "inline" ? "visible" : "hidden",
    }),
    [placement.right, placement.placement],
  );
  const actionStyle = useMemo(
    () => ({ ...placementSendStyle, width: sending ? 106 : 90 }),
    [sending],
  );
  return (
    <div style={containerStyle}>
      <div
        ref={placement.editorRef as never}
        data-testid="placement-editor"
        style={placementEditorStyle}
      >
        {!placement.visible ? <Harness /> : null}
      </div>
      <div ref={placement.barRef as never} data-testid="placement-bar" style={placementBarStyle}>
        <div ref={placement.leftRef as never}>
          <button type="button" style={placementModelStyle}>
            Model
          </button>
        </div>
        <div ref={placement.rightRef as never} style={placementRightStyle}>
          <button type="button" style={actionStyle}>
            {sending ? "Stop" : "Send"}
          </button>
        </div>
        <div ref={placement.candidateRef as never} style={candidateStyle}>
          <Harness presentation="inline" />
        </div>
        <div ref={placement.menuRef as never} style={menuMeasureStyle}>
          {placement.placement === "menu" ? <Harness presentation="menu" /> : null}
        </div>
      </div>
    </div>
  );
}

test("restores all three icons after sending when they fit inside the resize hysteresis band", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const group = page.getByTestId("composer-send-behavior-inline");
  const trigger = page.getByTestId("composer-send-behavior-menu-trigger");
  const render = (width: number, sending = false) =>
    act(() => root.render(<PlacementHarness width={width} sending={sending} />));
  try {
    render(900);
    await expect.element(group).toBeVisible();
    render(456);
    await expect.element(group).toBeVisible();
    render(456, true);
    await expect.element(trigger).toBeVisible();
    render(456);
    await expect.element(group).toBeVisible();
    await expect.element(trigger).not.toBeInTheDocument();
    expect(page.getByTestId("placement-bar").element().getBoundingClientRect().height).toBe(28);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test("three measured states and both transition bands preserve height and avoid duplicate legacy controls", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const render = (width: number) => act(() => root.render(<PlacementHarness width={width} />));
  const group = page.getByTestId("composer-send-behavior-inline");
  const trigger = page.getByTestId("composer-send-behavior-menu-trigger");
  const legacy = page.getByTestId("composer-send-behavior-overflow");
  try {
    for (const width of [900, 1100]) {
      render(width);
      await expect.element(group).toBeVisible();
      await expect.element(legacy).not.toBeInTheDocument();
    }
    render(449);
    await expect.element(trigger).toBeVisible();
    await expect.element(legacy).not.toBeInTheDocument();
    for (const width of [450, 454, 461]) {
      render(width);
      await expect.element(trigger).toBeVisible();
    }
    render(462);
    await expect.element(group).toBeVisible();
    render(385);
    await expect.element(legacy).toBeVisible();
    for (const width of [386, 389, 397]) {
      render(width);
      await expect.element(legacy).toBeVisible();
    }
    render(398);
    await expect.element(trigger).toBeVisible();
    expect(page.getByTestId("placement-bar").element().getBoundingClientRect().height).toBe(28);
    expect(page.getByTestId("placement-editor").element().getBoundingClientRect().height).toBe(48);
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});

test("one-icon menu stacks named radio icons, selects and closes, restores focus and dismisses", async () => {
  const container = document.createElement("div");
  container.style.padding = "200px";
  document.body.append(container);
  const root = createRegistriesRoot(container);
  try {
    // Match shared-menu component tests; real-app E2E retains normal animations.
    act(() =>
      root.render(
        <>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <Harness presentation="menu" />
        </>,
      ),
    );
    const trigger = page.getByTestId("composer-send-behavior-menu-trigger");
    await expect.element(trigger).toHaveAttribute("aria-haspopup", "menu");
    await trigger.hover();
    await expect
      .element(page.getByTestId("composer-send-behavior-menu-trigger-tooltip"))
      .toHaveTextContent("Steer");
    await trigger.click();
    const items = SEND_BEHAVIOR_OPTIONS.map((option) =>
      page.getByRole("menuitemradio", {
        name: en.settings.general.defaultSend.options[option.value],
        exact: true,
      }),
    );
    await expect.element(page.getByRole("menu", { name: "Default send" })).toBeVisible();
    // The shared popover animates its scale and focuses after placement.
    await expect.element(items[0]).toHaveFocus();
    await expect.poll(() => items[0].element().getBoundingClientRect().height).toBe(28);
    for (let index = 0; index < items.length; index++) {
      await expect.element(items[index]).toBeVisible();
      const bounds = items[index].element().getBoundingClientRect();
      expect(bounds.height).toBe(28);
      if (index > 0)
        expect(bounds.top).toBeGreaterThanOrEqual(
          items[index - 1].element().getBoundingClientRect().bottom,
        );
      await items[index].hover();
      await expect
        .element(page.getByTestId(SEND_BEHAVIOR_OPTIONS[index].testID + "-menu-tooltip"))
        .toHaveTextContent(
          en.settings.general.defaultSend.options[SEND_BEHAVIOR_OPTIONS[index].value],
        );
    }
    await expect.element(items[1]).toBeChecked();
    await items[2].click();
    await expect.element(items[2]).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger.element());
    await expect.element(trigger).toHaveAccessibleName("Mode: Queue");
    // Native keyboard navigation/dismissal is covered by the integrated app
    // test; Vitest remote keyboard input targets body for tabindex=-1 items.
    await trigger.click();
    await page.getByTestId("composer-send-behavior-menu-content-backdrop").click();
    await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
    await expect.element(trigger).toHaveFocus();
  } finally {
    act(() => root.unmount());
    container.remove();
  }
});
