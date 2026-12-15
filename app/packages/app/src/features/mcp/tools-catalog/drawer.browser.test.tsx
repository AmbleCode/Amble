import {
  act,
  createElement,
  StrictMode,
  useCallback,
  useMemo,
  useState,
  type ElementType,
} from "react";
import { createPortal } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { Text, View } from "react-native";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { Button } from "@/components/ui/button";
import { EditingTextInput } from "@/components/ui/text-input";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { i18n } from "@/i18n/i18next";
import { darkTheme, lightTheme, SPACING } from "@/styles/theme";
import { ToolsCatalogDrawer, ToolsCatalogLayout } from "./index";

const fixture = vi.hoisted(() => ({
  mode: "light",
  scale: 1,
  compact: false,
  query: vi.fn(),
  expanded: vi.fn(),
  add: vi.fn(),
}));

vi.mock("@/constants/layout", async (original) => ({
  ...(await original<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => fixture.compact,
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet } = await import("react-native");
  const { darkTheme: mockDarkTheme, lightTheme: mockLightTheme } = await import("@/styles/theme");
  const current = () => {
    const theme = fixture.mode === "dark" ? mockDarkTheme : mockLightTheme;
    return {
      ...theme,
      fontSize: Object.fromEntries(
        Object.entries(theme.fontSize).map(([key, value]) => [key, value * fixture.scale]),
      ) as typeof theme.fontSize,
    };
  };
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "light", setTheme: () => undefined },
    StyleSheet: {
      ...StyleSheet,
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              (typeof styles === "function" ? styles(current()) : styles)[key],
          },
        ),
    },
    withUnistyles: (
      Component: ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

let root: Root | undefined;
let container: HTMLDivElement | undefined;

beforeAll(async () => {
  await i18n.changeLanguage("en");
});
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  container?.remove();
  container = undefined;
  fixture.mode = "light";
  fixture.scale = 1;
  fixture.compact = false;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const retainedItemStyle = { paddingVertical: SPACING[3] };
const toolsAddAction = (
  <Button size="sm" testID="tools-add" onPress={fixture.add}>
    Add
  </Button>
);
const workspaceAddAction = (
  <Button size="sm" testID="workspace-add">
    Add
  </Button>
);

function RetainedContent({ name, itemCount = 24 }: { name: string; itemCount?: number }) {
  const visible = usePanelVisible();
  return (
    <View>
      <EditingTextInput
        initialValue=""
        accessibilityLabel={`${name} draft`}
        testID={`${name}-draft`}
      />
      {Array.from({ length: itemCount }, (_, index) => (
        <Text key={index} style={retainedItemStyle}>
          {name} item {index + 1}
        </Text>
      ))}
      {visible
        ? createPortal(<div data-testid={`${name}-portal`}>{name} portal</div>, document.body)
        : null}
    </View>
  );
}

function Pair({
  longText = false,
  unequalContent = false,
}: {
  longText?: boolean;
  unequalContent?: boolean;
}) {
  const [toolsQuery, setToolsQuery] = useState("");
  const [workspaceQuery, setWorkspaceQuery] = useState("");
  const [toolsExpanded, setToolsExpanded] = useState(true);
  const [parentVisible, setParentVisible] = useState(true);
  const resetToolsQuery = useCallback(() => setToolsQuery(""), []);
  const toggleParentVisible = useCallback(() => setParentVisible((value) => !value), []);
  const collapseTools = useCallback(() => setToolsExpanded(false), []);
  const changeToolsQuery = useCallback((query: string) => {
    fixture.query(query);
    setToolsQuery(query);
  }, []);
  const changeToolsExpanded = useCallback((expanded: boolean) => {
    fixture.expanded(expanded);
    setToolsExpanded(expanded);
  }, []);
  const workspaceToolbar = useMemo(
    () => (
      <View>
        <Button testID="workspace-picker" size="sm">
          {longText ? "Select a workspace with a long project name" : "Select workspace"}
        </Button>
        {unequalContent ? (
          <Text>Example project has a workspace selector and additional scope details.</Text>
        ) : null}
      </View>
    ),
    [longText, unequalContent],
  );
  return (
    <>
      <Button testID="reset-query" onPress={resetToolsQuery}>
        Reset query
      </Button>
      <Button testID="parent-visibility" onPress={toggleParentVisible}>
        Toggle parent visibility
      </Button>
      <Button testID="collapse-tools" onPress={collapseTools}>
        Collapse Tools
      </Button>
      <PanelVisibilityProvider visible={parentVisible}>
        <ToolsCatalogLayout testID="catalog-layout">
          <ToolsCatalogDrawer
            testID="tools"
            title={longText ? "Tools for this computer and its configured applications" : "Tools"}
            subtitle={
              longText ? "Configured applications on a computer with a long name" : undefined
            }
            searchLabel="Search tools"
            query={toolsQuery}
            onQueryChange={changeToolsQuery}
            expanded={toolsExpanded}
            onExpandedChange={changeToolsExpanded}
            action={toolsAddAction}
          >
            <RetainedContent name="tools" itemCount={unequalContent ? 16 : 24} />
          </ToolsCatalogDrawer>
          <ToolsCatalogDrawer
            testID="workspace"
            title={
              longText
                ? "Workspace Tools for the selected project and workspace"
                : "Workspace Tools"
            }
            searchLabel="Search workspace tools"
            query={workspaceQuery}
            onQueryChange={setWorkspaceQuery}
            toolbar={workspaceToolbar}
            action={workspaceAddAction}
          >
            <RetainedContent name="workspace" itemCount={unequalContent ? 32 : 24} />
          </ToolsCatalogDrawer>
        </ToolsCatalogLayout>
      </PanelVisibilityProvider>
    </>
  );
}

async function mount(width = 720, longText = false, unequalContent = false) {
  // A wide window with a narrow detail verifies the measured pane owns topology.
  await page.viewport(1100, 1000);
  container = document.createElement("div");
  container.style.width = `${width}px`;
  container.style.background =
    fixture.mode === "dark" ? darkTheme.colors.surface1 : lightTheme.colors.surface1;
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <StrictMode>
        <Pair longText={longText} unequalContent={unequalContent} />
      </StrictMode>,
    ),
  );
  return container;
}

const toolsToggle = () => page.getByTestId("tools-toggle");
const workspaceToggle = () => page.getByTestId("workspace-toggle");
const toolsSearch = () => page.getByRole("textbox", { name: "Search tools", exact: true });
const workspaceSearch = () =>
  page.getByRole("textbox", { name: "Search workspace tools", exact: true });
const list = (name: "tools" | "workspace") =>
  page.getByTestId(`${name}-list`).element() as HTMLElement;

test("search callbacks, external query reset and Add stay independent between drawers", async () => {
  await mount();
  await toolsSearch().fill("github");
  expect(fixture.query).toHaveBeenLastCalledWith("github");
  await expect.element(workspaceSearch()).toHaveValue("");
  await workspaceSearch().fill("board");
  await expect.element(toolsSearch()).toHaveValue("github");
  await page.getByTestId("reset-query").click();
  await expect.element(toolsSearch()).toHaveValue("");
  await expect.element(workspaceSearch()).toHaveValue("board");
  await page.getByTestId("tools-add").click();
  expect(fixture.add).toHaveBeenCalledTimes(1);
  expect(fixture.expanded).not.toHaveBeenCalled();
  await expect.element(toolsToggle()).toHaveAttribute("aria-expanded", "true");
});

test("collapse retains the child and query while composing expansion with parent visibility", async () => {
  await mount();
  const draft = page.getByTestId("tools-draft");
  const originalInput = draft.element();
  await draft.fill("Unfinished configuration");
  await toolsSearch().fill("linear");
  await toolsToggle().click();
  expect(fixture.expanded).toHaveBeenLastCalledWith(false);
  expect(document.querySelector('[data-testid="tools-portal"]')).toBeNull();
  expect(document.querySelector('[data-testid="workspace-portal"]')).not.toBeNull();
  await expect.element(page.getByTestId("tools-add")).toBeVisible();
  await expect.element(workspaceSearch()).toBeVisible();
  await toolsToggle().click();
  expect(draft.element()).toBe(originalInput);
  await expect.element(draft).toHaveValue("Unfinished configuration");
  await expect.element(toolsSearch()).toHaveValue("linear");
  await page.getByTestId("parent-visibility").click();
  expect(document.querySelector('[data-testid="tools-portal"]')).toBeNull();
  expect(document.querySelector('[data-testid="workspace-portal"]')).toBeNull();
  await toolsToggle().click();
  await toolsToggle().click();
  expect(document.querySelector('[data-testid="tools-portal"]')).toBeNull();
  await page.getByTestId("parent-visibility").click();
  expect(document.querySelector('[data-testid="tools-portal"]')).not.toBeNull();
  await expect.element(draft).toHaveValue("Unfinished configuration");
});

test("disclosure has a controlled region and supports keyboard toggling", async () => {
  await mount();
  const toggle = toolsToggle().element() as HTMLElement;
  const region = page.getByRole("region", { name: "Tools", exact: true }).element();
  const bodyId = toggle.getAttribute("aria-controls");
  expect(bodyId).toBeTruthy();
  expect(document.getElementById(bodyId!)?.contains(region)).toBe(true);
  expect(region.getAttribute("aria-labelledby")).toBe(toggle.id);
  await act(async () => toggle.focus());
  await userEvent.keyboard("{Enter}");
  await expect.element(toolsToggle()).toHaveAttribute("aria-expanded", "false");
  await userEvent.keyboard(" ");
  await expect.element(toolsToggle()).toHaveAttribute("aria-expanded", "true");
  await expect.element(workspaceToggle()).toHaveAttribute("aria-expanded", "true");
});

test("each list scrolls independently while headers, scope controls and search stay fixed", async () => {
  await mount();
  await expect
    .poll(() => list("tools").scrollHeight - list("tools").clientHeight)
    .toBeGreaterThan(100);
  // The lists can fill before the drawer reaches its final height, so measure the fixed
  // controls only once their positions stop changing.
  const fixedTops = () =>
    [
      toolsToggle().element().getBoundingClientRect().top,
      toolsSearch().element().getBoundingClientRect().top,
      page.getByTestId("workspace-picker").element().getBoundingClientRect().top,
    ].join(",");
  let lastTops = "";
  await expect
    .poll(async () => {
      const tops = fixedTops();
      const settled = tops === lastTops;
      lastTops = tops;
      return settled;
    })
    .toBe(true);
  const left = list("tools");
  const right = list("workspace");
  const headerTop = toolsToggle().element().getBoundingClientRect().top;
  const searchTop = toolsSearch().element().getBoundingClientRect().top;
  const pickerTop = page.getByTestId("workspace-picker").element().getBoundingClientRect().top;
  await act(async () => {
    left.scrollTop = 120;
  });
  expect(left.scrollTop).toBe(120);
  expect(right.scrollTop).toBe(0);
  await act(async () => {
    right.scrollTop = 80;
  });
  expect(left.scrollTop).toBe(120);
  expect(toolsToggle().element().getBoundingClientRect().top).toBe(headerTop);
  expect(toolsSearch().element().getBoundingClientRect().top).toBe(searchTop);
  expect(page.getByTestId("workspace-picker").element().getBoundingClientRect().top).toBe(
    pickerTop,
  );
  await toolsToggle().click();
  await toolsToggle().click();
  expect(list("tools")).toBe(left);
  expect(left.scrollTop).toBe(120);
  expect(right.scrollTop).toBe(80);
});

for (const width of [640, 1000]) {
  test(`matches open outer heights with unequal toolbar/content at ${width}px and retains independent state`, async () => {
    const surface = await mount(width, false, true);
    const bounds = (name: "tools" | "workspace") =>
      page.getByTestId(name).element().getBoundingClientRect();
    const heightDifference = () => Math.abs(bounds("tools").height - bounds("workspace").height);
    await expect.poll(() => bounds("workspace").left >= bounds("tools").right).toBe(true);
    await expect.poll(heightDifference).toBeLessThan(1);
    expect(bounds("workspace").top).toBe(bounds("tools").top);
    expect(workspaceSearch().element().getBoundingClientRect().top).toBeGreaterThan(
      toolsSearch().element().getBoundingClientRect().top,
    );

    const left = list("tools");
    const right = list("workspace");
    const draft = page.getByTestId("tools-draft");
    const input = draft.element();
    await draft.fill("Retain this draft while the cards stretch");
    await toolsSearch().fill("Keep tool query");
    await workspaceSearch().fill("Keep workspace query");
    const headerTop = toolsToggle().element().getBoundingClientRect().top;
    const searchTop = toolsSearch().element().getBoundingClientRect().top;
    const pickerTop = page.getByTestId("workspace-picker").element().getBoundingClientRect().top;
    await act(async () => {
      left.scrollTop = 120;
    });
    expect(left.scrollTop).toBe(120);
    expect(right.scrollTop).toBe(0);
    await act(async () => {
      right.scrollTop = 80;
    });
    expect(left.scrollTop).toBe(120);
    expect(right.scrollTop).toBe(80);
    expect(left.clientHeight).toBeLessThanOrEqual(360);
    expect(right.clientHeight).toBeLessThanOrEqual(360);
    expect(toolsToggle().element().getBoundingClientRect().top).toBe(headerTop);
    expect(toolsSearch().element().getBoundingClientRect().top).toBe(searchTop);
    expect(page.getByTestId("workspace-picker").element().getBoundingClientRect().top).toBe(
      pickerTop,
    );

    // A collapsed drawer shrinks independently instead of keeping an empty tall shell.
    await toolsToggle().click();
    expect(bounds("tools").height).toBeLessThan(bounds("workspace").height);
    await expect.element(workspaceToggle()).toHaveAttribute("aria-expanded", "true");
    expect(right.scrollTop).toBe(80);
    await toolsToggle().click();
    await expect.poll(heightDifference).toBeLessThan(1);
    expect(list("tools")).toBe(left);
    expect(list("workspace")).toBe(right);
    expect(left.scrollTop).toBe(120);
    expect(right.scrollTop).toBe(80);
    expect(draft.element()).toBe(input);
    await expect.element(draft).toHaveValue("Retain this draft while the cards stretch");

    await act(async () => {
      surface.style.width = "639px";
    });
    await expect.poll(() => bounds("workspace").top >= bounds("tools").bottom).toBe(true);
    expect(bounds("workspace").height).toBeGreaterThan(bounds("tools").height);
    await act(async () => {
      surface.style.width = `${width}px`;
    });
    await expect.poll(() => bounds("workspace").left >= bounds("tools").right).toBe(true);
    await expect.poll(heightDifference).toBeLessThan(1);
    expect(draft.element()).toBe(input);
    expect(left.scrollTop).toBe(120);
    expect(right.scrollTop).toBe(80);
    await expect.element(toolsSearch()).toHaveValue("Keep tool query");
    await expect.element(workspaceSearch()).toHaveValue("Keep workspace query");
  });
}

for (const [width, columns, mode, scale] of [
  [720, true, "light", 1],
  [640, true, "dark", 1],
  [639, false, "light", 1],
  [320, false, "dark", 1.5],
] as const) {
  test(`uses actual ${width}px detail width with ${mode} theme and ${scale}x long text`, async () => {
    fixture.mode = mode;
    fixture.scale = scale;
    fixture.compact = width < 640;
    const surface = await mount(width, true);
    const rect = (name: string) => page.getByTestId(name).element().getBoundingClientRect();
    await expect
      .poll(() => {
        const left = rect("tools");
        const right = rect("workspace");
        return columns ? right.left >= left.right : right.top >= left.bottom;
      })
      .toBe(true);
    expect(surface.scrollWidth).toBeLessThanOrEqual(surface.clientWidth + 1);
    for (const name of ["tools", "workspace"] as const) {
      const drawer = rect(name);
      const add = rect(`${name}-add`);
      const search = rect(`${name}-search`);
      expect(add.left).toBeGreaterThanOrEqual(drawer.left);
      expect(add.right).toBeLessThanOrEqual(drawer.right + 1);
      expect(search.right).toBeLessThanOrEqual(drawer.right + 1);
      await expect.element(page.getByTestId(`${name}-add`)).toBeVisible();
    }
  });
}
