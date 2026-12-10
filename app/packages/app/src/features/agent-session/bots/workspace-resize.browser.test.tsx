import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { CommandCenterProvider } from "@/command-center/provider";
import { i18n } from "@/i18n/i18next";
import { KeyboardActionDispatcherProvider } from "@/keyboard/keyboard-action-dispatcher-context";
import { DotsWorkspace } from "./workspace";
import { createDotsRepository } from "./repository";
import { emptyDotsData } from "./model";
const appearance = vi.hoisted(() => ({ mode: "dark" }));
function noAction() {}
const conversationDraft = <input aria-label="Conversation draft" defaultValue="Retained draft" />;
function createActions(repository: ReturnType<typeof createDotsRepository>) {
  return {
    change: repository.change,
    createId: () => "new",
    confirm: async () => false,
    prepareChat: noAction,
    renderComposer: () => <input aria-label="Specialist task" />,
  };
}
vi.mock("lucide-react-native", async () => await import("lucide-react"));
vi.mock("react-native-svg", async () => {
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
    "LinearGradient",
    "RadialGradient",
    "Stop",
  ].map((name) => {
    const tag = name === "Svg" ? "svg" : name.charAt(0).toLowerCase() + name.slice(1);
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  const XmlSvg = ({ xml, width, height }: { xml: string; width?: number; height?: number }) =>
    react.createElement("img", {
      src: `data:image/svg+xml,${encodeURIComponent(xml)}`,
      width,
      height,
      alt: "",
    });
  return { ...components, SvgXml: XmlSvg, SvgCss: XmlSvg, default: components.Svg };
});
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const { StyleSheet: nativeStyles } = await import("react-native");
  const current = () => (appearance.mode === "dark" ? darkTheme : lightTheme);
  type Palette = ReturnType<typeof current>;
  const responsive = (value: unknown): unknown => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const record = value as Record<string, unknown>;
    if ("xs" in record && "md" in record) return window.innerWidth < 720 ? record.xs : record.md;
    return Object.fromEntries(
      Object.entries(record).map(([key, entry]) => [key, responsive(entry)]),
    );
  };
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...nativeStyles,
      create: (styles: Record<string, unknown> | ((theme: Palette) => Record<string, unknown>)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              responsive(typeof styles === "function" ? styles(current())[key] : styles[key]),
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
// Native Gorhom sheets need the separate device harness; the web dialog presentation stands in.
vi.mock("@/components/adaptive-modal-sheet-layout", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  presentsAsCompactSheet: () => false,
}));

test("compact Bots navigation unmounts on widening and retains the conversation draft", async () => {
  await i18n.changeLanguage("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(440, 900);
  const repository = createDotsRepository({
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {},
  });
  await repository.load();
  repository.change(() => ({
    ...emptyDotsData(),
    dots: [{ id: "writer", name: "Writer", instructions: "", spaceId: null }],
    selectedDotId: "writer",
  }));
  const actions = createActions(repository);
  const container = document.createElement("div");
  Object.assign(container.style, { height: "100vh", display: "flex" });
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <KeyboardActionDispatcherProvider>
          <CommandCenterProvider>
            <DotsWorkspace
              snapshot={repository.getSnapshot()}
              actions={actions}
              retry={noAction}
              copyBackup={noAction}
              reloadSaved={noAction}
              conversationKey="saved-chat"
              conversation={conversationDraft}
            />
          </CommandCenterProvider>
        </KeyboardActionDispatcherProvider>,
      ),
    );
    const draft = page.getByRole("textbox", { name: "Conversation draft" });
    const sidebar = page.getByTestId("bot-board");
    const toggle = page.getByRole("button", { name: "Toggle Bots navigation", exact: true });
    await expect.element(sidebar).not.toBeInTheDocument();
    await page.viewport(1440, 900);
    await expect.element(sidebar).toBeVisible();
    await draft.fill("Continue typing");
    await expect.element(draft).toHaveValue("Continue typing");
    await page.viewport(440, 900);
    await expect.element(sidebar).not.toBeInTheDocument();
    await expect.element(draft).toHaveValue("Continue typing");
    // A phone has no navigation sheet: the menu button shows the Bots overview instead.
    await toggle.click();
    await expect.element(page.getByTestId("bots-overview")).toBeVisible();
    await expect.element(page.getByTestId("bots-overview")).toHaveTextContent("Writer");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
