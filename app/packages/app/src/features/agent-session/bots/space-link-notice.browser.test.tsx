import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { enDelta } from "@/features/navigation/i18n-overlay/locales/en";
import { botsActionsResources } from "@/i18n/resources/bots-actions";
import { DotSettings, type DotsWorkspaceActions } from "./dot-home";
import { emptyDotsData } from "./model";

const appearance = vi.hoisted(() => ({ mode: "light" }));
// The web build of the sheet; the native-only module draws nothing in a browser test.
vi.mock("@gorhom/bottom-sheet", async () => import("@gorhom/bottom-sheet/lib/module/index.js"));
function noop() {}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function settings(props: React.ComponentProps<typeof DotSettings>) {
  return (
    <QueryClientProvider client={queryClient}>
      <DotSettings {...props} />
    </QueryClientProvider>
  );
}
function buildProps() {
  const dot = {
    id: "jett",
    name: "Jett",
    instructions: "",
    spaceId: "marketing",
    authorizedSpaceIds: ["marketing", "held"],
  };
  const space = (id: string, name: string, linked: boolean) => ({
    id,
    name,
    description: "",
    ...(linked ? { hostBinding: { serverId: "host", spaceId: id } } : {}),
  });
  const data = {
    ...emptyDotsData(),
    selectedDotId: dot.id,
    dots: [dot],
    spaces: [
      space("marketing", "Marketing Team", false),
      space("held", "Held", true),
      space("other", "Not ticked", false),
    ],
  };
  const actions = {
    change: () => true,
    createId: () => "id",
    confirm: async () => false,
    prepareChat: noop,
    renderComposer: () => null,
  } as unknown as DotsWorkspaceActions;
  return { dot, data, actions, close: noop, placement: "embedded" as const };
}

for (const width of [1100, 390]) {
  test(`only a ticked Space with no computer says to link it (${width}px)`, async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    const container = document.createElement("div");
    Object.assign(container.style, { width: `${width}px`, padding: "0" });
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(settings(buildProps())));
    try {
      await act(async () => {
        await page.getByTestId("bot-settings-spaces-toggle").click();
      });
      const notice = page.getByText("BOT_PAGES_SPACE_NOT_LINKED", { exact: false });
      await expect.element(notice).toBeVisible();
      expect(notice.elements()).toHaveLength(1);
      await expect.element(notice).toHaveTextContent("choose Link Space");
      const box = notice.element().getBoundingClientRect();
      expect(box.right).toBeLessThanOrEqual(width + 1);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  }, 60_000);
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
    "SvgXml",
    "LinearGradient",
    "RadialGradient",
    "Stop",
    "Text",
    "Mask",
    "Image",
  ].map((name) => {
    const tags: Record<string, string> = {
      ClipPath: "clipPath",
      LinearGradient: "linearGradient",
      RadialGradient: "radialGradient",
      SvgXml: "svg",
    };
    const tag = tags[name] ?? name.toLowerCase();
    const Component = ({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) =>
      react.createElement(tag, { ...props, "data-testid": testID }, children);
    return [name, Component];
  });
  const components = Object.fromEntries(entries);
  return { ...components, default: components.Svg };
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
vi.mock("react-i18next", () => ({
  initReactI18next: { type: "3rdParty", init: () => undefined },
  I18nextProvider: ({ children }: { children: React.ReactNode }) => children,
  useTranslation: () => ({
    t: (key: string, values: Record<string, string> = {}) => {
      const resources: Record<string, string> = {
        "botsActions.spaceNotLinked": botsActionsResources.en.spaceNotLinked,
        "botsActions.spaceElsewhere": botsActionsResources.en.spaceElsewhere,
        "settings.host.skills.catalog.computerLabel":
          enDelta.settings.host.skills.catalog.computerLabel,
      };
      return (resources[key] ?? key).replace(
        /\{\{(\w+)\}\}/gu,
        (_match, name: string) => values[name],
      );
    },
  }),
}));

async function renderWithComputer(answer: Promise<boolean>) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1100, 900);
  const base = buildProps();
  const linkSpace = vi.fn(async () => {});
  const confirm = vi.fn((_input: Parameters<DotsWorkspaceActions["confirm"]>[0]) => answer);
  const props = {
    ...base,
    dot: {
      ...base.dot,
      computerBinding: { serverId: "host", workspaceId: null, source: null },
    },
    actions: {
      ...base.actions,
      confirm,
      linkSpace,
      hosts: [{ serverId: "host", label: "Studio PC", available: true }],
    } as unknown as DotsWorkspaceActions,
  };
  const container = document.createElement("div");
  Object.assign(container.style, { width: "1100px", padding: "0" });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(settings(props)));
  await act(async () => {
    await page.getByTestId("bot-settings-spaces-toggle").click();
  });
  const close = async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  };
  return { container, confirm, linkSpace, close };
}

async function pressLink() {
  await act(async () => {
    await page.getByTestId("link-space-marketing").click();
  });
}

test("asks which computer first and sends nothing until the person confirms", async () => {
  let answer: (value: boolean) => void = noop;
  const view = await renderWithComputer(
    new Promise<boolean>((resolve) => {
      answer = resolve;
    }),
  );
  try {
    // Only the ticked, unlinked Space offers the action.
    await expect.element(page.getByTestId("link-space-marketing")).toBeVisible();
    expect(view.container.querySelector('[data-testid="link-space-other"]')).toBeNull();
    await pressLink();
    expect(view.confirm).toHaveBeenCalledTimes(1);
    const question = view.confirm.mock.calls[0]?.[0];
    expect(question?.title).toBe("Link Space to computer?");
    expect(question?.message).toContain("Computer: Studio PC");
    expect(view.linkSpace).not.toHaveBeenCalled();
    await act(async () => answer(true));
    expect(view.linkSpace).toHaveBeenCalledWith("marketing", "host");
  } finally {
    await view.close();
  }
});

test("sends nothing when the person cancels", async () => {
  const view = await renderWithComputer(Promise.resolve(false));
  try {
    await pressLink();
    expect(view.confirm).toHaveBeenCalledTimes(1);
    expect(view.linkSpace).not.toHaveBeenCalled();
  } finally {
    await view.close();
  }
});

test("a ticked Space on another computer says so and names it; one on the Bot's own does not", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(390, 900);
  const base = buildProps();
  const props = {
    ...base,
    dot: {
      ...base.dot,
      spaceId: "held",
      authorizedSpaceIds: ["held", "away"],
      computerBinding: { serverId: "host", workspaceId: null, source: null },
    },
    data: {
      ...base.data,
      spaces: [
        ...base.data.spaces,
        {
          id: "away",
          name: "Away",
          description: "",
          hostBinding: { serverId: "laptop", spaceId: "away" },
        },
      ],
    },
    actions: { ...base.actions, hosts: [{ serverId: "laptop", label: "Travel laptop" }] },
  };
  const container = document.createElement("div");
  Object.assign(container.style, { width: "390px", padding: "0" });
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(settings(props as never as typeof base)));
  try {
    await act(async () => {
      await page.getByTestId("bot-settings-spaces-toggle").click();
    });
    const notice = page.getByText("BOT_PAGES_SPACE_ELSEWHERE", { exact: false });
    await expect.element(notice).toBeVisible();
    expect(notice.elements()).toHaveLength(1);
    expect(notice.element().getBoundingClientRect().right).toBeLessThanOrEqual(391);
    await expect.element(page.getByText("Travel laptop", { exact: false })).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
}, 60_000);
