import React, { act } from "react";
import { createRegistriesRoot } from "@/core-actions/testing";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { DotSettings, type DotsWorkspaceActions } from "./dot-home";
import { emptyDotsData } from "./model";

const appearance = vi.hoisted(() => ({ mode: "light" }));
// The web build of the sheet; the native-only module draws nothing in a browser test.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
vi.mock("@/hooks/use-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-settings")>()),
  useAppSettings: () => ({ settings: { botCostHistory: false }, updateSettings: vi.fn() }),
}));
const OUT = "../../../../../../../output/bots-talk-back-20261116";
function noop() {}

function buildProps() {
  const dot = {
    id: "researcher",
    name: "Researcher",
    instructions: "",
    spaceId: null,
    readAloud: true,
  };
  const data = { ...emptyDotsData(), selectedDotId: dot.id, dots: [dot] };
  const actions = {
    change: () => true,
    createId: () => "id",
    confirm: async () => false,
    prepareChat: noop,
    renderComposer: () => null,
  } as unknown as DotsWorkspaceActions;
  return { dot, data, actions, close: noop, placement: "embedded" as const };
}

async function mount(mode: "light" | "dark", width: number) {
  appearance.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  document.body.style.background = mode === "dark" ? "#0b0b0c" : "#ffffff";
  const settingsProps = buildProps();
  const container = document.createElement("div");
  Object.assign(container.style, { width: `${width}px`, padding: "0" });
  document.body.append(container);
  const root = createRegistriesRoot(container);
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={queries}>
        <BottomSheetModalProvider>
          <DotSettings {...settingsProps} />
        </BottomSheetModalProvider>
      </QueryClientProvider>,
    ),
  );
  return async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  };
}

for (const mode of ["light", "dark"] as const) {
  for (const width of [1100, 390]) {
    test(`read-aloud switch ${mode} ${width}`, async () => {
      const cleanup = await mount(mode, width);
      try {
        // An older test stopped at the switch alone; the pane now keeps the three voice controls
        // behind one closed row, so the same switch is one press away.
        await act(async () => page.getByTestId("bot-settings-voice-toggle").click());
        const row = page.getByTestId("bot-settings-read-aloud");
        await expect.element(row).toBeVisible();
        await expect.element(page.getByText("Read answers aloud")).toBeVisible();
        await row.element().scrollIntoView();
        await page.screenshot({ path: `${OUT}/settings-switch-${mode}-${width}.png` });
      } finally {
        await cleanup();
      }
    }, 60_000);
  }
}

test("a device that cannot speak is offered only the settings that work on it", async () => {
  const speech = Object.getOwnPropertyDescriptor(window, "speechSynthesis");
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    // Only a network voice, which Amble does not use.
    value: Object.assign(new EventTarget(), {
      cancel: noop,
      getVoices: () => [{ name: "Network", voiceURI: "network", localService: false }],
    }),
  });
  const cleanup = await mount("light", 390);
  try {
    await act(async () => page.getByTestId("bot-settings-voice-toggle").click());
    await expect.element(page.getByTestId("bot-settings-voice")).toBeVisible();
    expect(page.getByTestId("bot-settings-read-aloud").elements()).toHaveLength(0);
  } finally {
    await cleanup();
    if (speech) Object.defineProperty(window, "speechSynthesis", speech);
    else Reflect.deleteProperty(window, "speechSynthesis");
  }
});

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
  ].map((name) => {
    const tag = name === "ClipPath" ? "clipPath" : name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  // The shared stand-in supplies the elements these hand-made ones leave out (SvgXml and others).
  // The global alias points react-native-svg at this stand-in, so a plain import here resolves back
  // to this mock and never settles; read the real stand-in instead.
  const stub = await vi.importActual<Record<string, unknown>>(
    "../../../../test-stubs/react-native-svg-elements",
  );
  return { ...stub, ...components, default: components.Svg };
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
