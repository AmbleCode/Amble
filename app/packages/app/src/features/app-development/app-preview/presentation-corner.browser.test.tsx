import { act, createElement, type CSSProperties, type ElementType } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { RetainedPanelActivity } from "@/components/retained-panel";
import {
  findPaneContainingTab,
  useWorkspaceLayoutStore,
  type SplitNode,
} from "@/stores/workspace-layout-store";
import { darkTheme } from "@/styles/theme";
import { StudioPresentation } from "./presentation";

vi.mock("@/constants/platform", async (original) => ({
  ...(await original<object>()),
  getIsElectron: () => true,
}));
vi.mock("react-i18next", async (original) => ({
  ...(await original<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => "/",
  useSegments: () => [],
}));
// These browser tabs have no plugin targets. Keep plugin bundle evaluation out
// of this layout/store regression while retaining the real placement logic.
vi.mock("@/plugins/registry", () => ({
  pluginRegistry: { getSnapshot: () => [] },
}));
vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    useUnistyles: () => ({ theme, rt: { breakpoint: "lg" } }),
    withUnistyles: (Component: ElementType) =>
      function Themed({ uniProps, ...props }: { uniProps?: (value: typeof theme) => object }) {
        return createElement(Component, { ...props, ...uniProps?.(theme) });
      },
    StyleSheet: {
      create: <T,>(styles: T | ((value: typeof theme) => T)) =>
        typeof styles === "function" ? (styles as (value: typeof theme) => T)(theme) : styles,
    },
  };
});

const workspaceKey = "host:studio-corner-regression";
const foreignPaneStyle = { width: 180, height: 200 };
const sidebarStyle: CSSProperties = { position: "absolute", width: 240, height: 900 };
const sourceStyle: CSSProperties = { display: "flex", flexDirection: "column", flex: 1 };

function layoutStyles(
  foreignHidden: boolean,
  sideHidden: boolean,
  active: boolean,
  sideWidth: number,
) {
  return {
    foreign: { display: foreignHidden ? "none" : "block" },
    workspace: {
      position: "absolute",
      left: 240,
      right: 0,
      top: 60,
      height: 720,
      display: active ? "flex" : "none",
      background: darkTheme.colors.surface0,
    } satisfies CSSProperties,
    side: {
      display: sideHidden ? "none" : "block",
      width: sideWidth,
      flexShrink: 0,
      marginBottom: 444,
      background: darkTheme.colors.surface1,
    },
  };
}
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let studioTabId: string;
let sourcePaneId: string;
let sidePaneId: string;

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  useWorkspaceLayoutStore.setState({ layoutByWorkspace: {}, sidePaneIdByWorkspace: {} });
  document.body.style.cssText = "";
});

async function setup(width = 1440) {
  await page.viewport(width, 900);
  document.body.style.cssText = `margin:0;background:${darkTheme.colors.surface0};color:${darkTheme.colors.foreground}`;
  container = document.createElement("div");
  container.id = "root";
  document.body.append(container);
  // Expo mounts the app below #root; Studio portals are its siblings. Keep
  // that stacking boundary so this fixture does not paint over its own portal.
  const app = document.createElement("div");
  app.style.cssText = "position:relative;z-index:0";
  container.append(app);
  root = createRoot(app);
  useWorkspaceLayoutStore.setState({ layoutMode: "split-panes" });
  const store = useWorkspaceLayoutStore.getState();
  studioTabId = store.openTab({
    workspaceKey,
    target: { kind: "browser", browserId: "studio-preview" },
    state: { ambleView: "studio" },
    intent: "new",
  })!;
  sourcePaneId = findPaneContainingTab(
    useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey].root,
    studioTabId,
  )!.id;
  sidePaneId = store.ensureSidePane(workspaceKey)!;
}

async function renderCorner({
  foreignHidden = true,
  sideHidden = false,
  active = true,
  sideWidth = 360,
}: {
  foreignHidden?: boolean;
  sideHidden?: boolean;
  active?: boolean;
  sideWidth?: number;
} = {}) {
  const styles = layoutStyles(foreignHidden, sideHidden, active, sideWidth);
  await act(async () =>
    root.render(
      <>
        <div data-workspace-layout="other-host:other-workspace" style={styles.foreign}>
          <div
            data-workspace-pane-id={sidePaneId}
            data-testid={`workspace-pane-${sidePaneId}`}
            style={foreignPaneStyle}
          />
        </div>
        <aside style={sidebarStyle}>Projects</aside>
        <div data-workspace-layout={workspaceKey} style={styles.workspace}>
          <RetainedPanelActivity active={active}>
            <div
              data-workspace-pane-id={sourcePaneId}
              data-testid="corner-source"
              style={sourceStyle}
            >
              <p>Project source</p>
              <StudioPresentation
                enabled
                visible
                corner
                workspaceKey={workspaceKey}
                tabId={studioTabId}
              >
                <input aria-label="Studio app draft" defaultValue="" />
              </StudioPresentation>
            </div>
            <div
              data-workspace-pane-id={sidePaneId}
              data-testid={`workspace-pane-${sidePaneId}`}
              style={styles.side}
            >
              Agent
            </div>
          </RetainedPanelActivity>
        </div>
      </>,
    ),
  );
}

test.each([true, false])(
  "corner Studio uses its own workspace when another pane is hidden=%s",
  async (foreignHidden) => {
    await setup();
    await renderCorner({ foreignHidden });
    const frame = page.getByTestId("studio-corner");
    await expect.element(frame).toBeVisible();
    const side = container.querySelector(
      `[data-workspace-layout="${workspaceKey}"] [data-workspace-pane-id="${sidePaneId}"]`,
    )!;
    await expect
      .poll(() => frame.element().getBoundingClientRect().left)
      .toBe(side.getBoundingClientRect().left + 12);
    expect(frame.element().getBoundingClientRect().right).toBe(
      side.getBoundingClientRect().right - 12,
    );
    expect(frame.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(780);
    await page.getByRole("textbox", { name: "Studio app draft" }).fill("keep this preview draft");
    await renderCorner({ foreignHidden, sideWidth: 420 });
    await expect.poll(() => frame.element().getBoundingClientRect().width).toBe(396);
    await expect
      .element(page.getByRole("textbox", { name: "Studio app draft" }))
      .toHaveValue("keep this preview draft");
  },
);

test("hidden side panes fall back to the source pane and hidden workspaces hide the portal", async () => {
  await setup(900);
  await renderCorner({ sideHidden: true });
  const frame = page.getByTestId("studio-corner");
  const source = page.getByTestId("corner-source").element();
  await expect
    .poll(() => frame.element().getBoundingClientRect().left)
    .toBe(source.getBoundingClientRect().left + 12);
  expect(frame.element().getBoundingClientRect().right).toBeLessThanOrEqual(900);
  await page.getByRole("textbox", { name: "Studio app draft" }).fill("retained work");
  const original = frame.element();
  await renderCorner({ sideHidden: true, active: false });
  await expect.element(page.getByTestId("studio-expand")).not.toBeVisible();
  await renderCorner({ sideHidden: true });
  await expect.element(page.getByTestId("studio-expand")).toBeVisible();
  expect(frame.element()).toBe(original);
  await expect
    .element(page.getByRole("textbox", { name: "Studio app draft" }))
    .toHaveValue("retained work");
});

test("Expand Studio docks the same tab below this workspace's side pane", async () => {
  await setup();
  const store = useWorkspaceLayoutStore.getState();
  store.openTab({
    workspaceKey: "other-host:other-workspace",
    target: { kind: "browser", browserId: "foreign-preview" },
    intent: "new",
  });
  const foreignLayout =
    useWorkspaceLayoutStore.getState().layoutByWorkspace["other-host:other-workspace"];
  await renderCorner();
  await page.getByRole("button", { name: "Expand Studio", exact: true }).click();
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  const pane = findPaneContainingTab(layout.root, studioTabId)!;
  expect(pane.id).not.toBe(sourcePaneId);
  expect(layout.focusedPaneId).toBe(pane.id);
  expect(pane.tabIds).toContain(studioTabId);
  const isDockedBelow = (node: SplitNode): boolean => {
    if (node.kind !== "group") return false;
    const [upper, lower] = node.group.children;
    return (
      (node.group.direction === "vertical" &&
        upper?.kind === "pane" &&
        upper.pane.id === sidePaneId &&
        lower?.kind === "pane" &&
        lower.pane.id === pane.id) ||
      node.group.children.some(isDockedBelow)
    );
  };
  expect(isDockedBelow(layout.root)).toBe(true);
  expect(useWorkspaceLayoutStore.getState().layoutByWorkspace["other-host:other-workspace"]).toBe(
    foreignLayout,
  );
});
