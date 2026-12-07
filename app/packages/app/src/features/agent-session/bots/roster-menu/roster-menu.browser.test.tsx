import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { BotRosterRow } from "./bot-roster-menu";
import { MentionSuggestions } from "../mentions";
import type { BotRosterActions } from "./types";

const appearance = vi.hoisted(() => ({ mode: "light" }));
const dot = { id: "ada", name: "Ada", instructions: "Review.", spaceId: null };

function fakeActions(): BotRosterActions {
  return {
    open: vi.fn(),
    newTask: vi.fn(),
    rename: vi.fn(),
    changePet: vi.fn(),
    exportBot: vi.fn(),
    remove: vi.fn(),
  };
}

async function mount(node: React.ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(420, 500);
  const container = document.createElement("div");
  Object.assign(container.style, { width: "360px", padding: "12px" });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return {
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    },
  };
}

test("the visible More button opens the roster menu and runs an action", async () => {
  const actions = fakeActions();
  const view = await mount(
    <BotRosterRow dot={dot} actions={actions}>
      <button type="button">Open bot Ada</button>
    </BotRosterRow>,
  );
  try {
    await page.getByRole("button", { name: "More actions for Ada" }).click();
    await expect.element(page.getByText("New task with this bot")).toBeVisible();
    await expect.element(page.getByText("Export bot package")).toBeVisible();
    await page.getByText("New task with this bot").click();
    expect(actions.newTask).toHaveBeenCalledWith("ada");
  } finally {
    await view.cleanup();
  }
}, 60_000);

test("right click on the row opens the same menu", async () => {
  const actions = fakeActions();
  const view = await mount(
    <BotRosterRow dot={dot} actions={actions}>
      <button type="button">Open bot Ada</button>
    </BotRosterRow>,
  );
  try {
    await page.getByRole("button", { name: "Open bot Ada" }).click({ button: "right" });
    await expect.element(page.getByText("Remove bot")).toBeVisible();
    await page.getByText("Remove bot").click();
    expect(actions.remove).toHaveBeenCalledWith("ada");
  } finally {
    await view.cleanup();
  }
}, 60_000);

test("mention suggestions are named buttons that report the chosen bot", async () => {
  const pick = vi.fn();
  const view = await mount(
    <MentionSuggestions
      bots={[
        { id: "ada", name: "Ada" },
        { id: "ravi", name: "Ravi" },
      ]}
      pick={pick}
    />,
  );
  try {
    await page.getByRole("button", { name: "Mention Ravi" }).click();
    expect(pick).toHaveBeenCalledWith({ id: "ravi", name: "Ravi" });
  } finally {
    await view.cleanup();
  }
}, 60_000);

vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-svg", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-svg")>();
  const react = await import("react");
  const entries = [
    "Svg",
    "Path",
    "Circle",
    "G",
    "Line",
    "Rect",
    "Polyline",
    "Polygon",
    "Ellipse",
    "Defs",
    "ClipPath",
    "Stop",
    "LinearGradient",
    "RadialGradient",
    "Mask",
    "Use",
    "Pattern",
  ].map((name) => {
    const tag =
      name === "ClipPath" || name.endsWith("Gradient")
        ? name[0].toLowerCase() + name.slice(1)
        : name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  // Provider and bot marks serialize SVG through these names.
  const Xml = () => null;
  return {
    ...actual,
    ...components,
    SvgXml: Xml,
    SvgCss: Xml,
    SvgUri: Xml,
    SvgFromXml: Xml,
    default: components.Svg,
  };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: Palette, rt?: object) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: Palette, rt?: object) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current(), { breakpoint: "md" }),
          ...uniProps?.(current(), { breakpoint: "md" }),
        });
      },
  };
});
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) =>
      key === "common.actions.close"
        ? "Close"
        : key.replace(/\{\{(\w+)\}\}/gu, (_match, name: string) => values[name]),
  }),
}));
