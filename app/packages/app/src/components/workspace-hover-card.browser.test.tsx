import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { WorkspaceHoverCard } from "./workspace-hover-card";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import { WEB_SURFACE_PLANE } from "@/lib/overlay-root";
const copied = vi.hoisted(() => vi.fn());
// Exercise real RN-web geometry and hit testing without native animation bookkeeping.
vi.mock("react-native-reanimated", async () => {
  const { View } = await import("react-native");
  return {
    default: {
      View: React.forwardRef(function StaticAnimatedView(
        {
          entering: _entering,
          exiting: _exiting,
          ...props
        }: React.ComponentProps<typeof View> & { entering?: unknown; exiting?: unknown },
        ref: React.Ref<React.ComponentRef<typeof View>>,
      ) {
        return <View {...props} ref={ref} />;
      }),
    },
    FadeIn: { duration: () => undefined },
    FadeOut: { duration: () => undefined },
  };
});
vi.mock("lucide-react-native", () => ({
  Check: () => null,
  Copy: () => null,
  ExternalLink: () => null,
  FileDiff: () => null,
  Folder: () => null,
  GitBranch: () => null,
  Server: () => null,
}));
vi.mock("@/utils/copy-to-clipboard", () => ({ copyToClipboard: copied }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("@/components/sidebar-workspace-list", () => ({ PrBadge: () => null }));
vi.mock("@/components/diff-stat", () => ({ DiffStat: () => null }));
vi.mock("@/git/forge-icon", () => ({ ForgeBrandIcon: () => null }));
vi.mock("@/git/check-presentation.view", () => ({
  CheckPresentationIcon: () => null,
  getCheckPresentationTone: () => "muted",
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => [{ serverId: "office", label: "Robinsons-MacBook-Air.local" }],
}));
vi.mock("@getpaseo/highlight", () => ({ darkHighlightColors: {}, lightHighlightColors: {} }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const fixture = vi.hoisted(() => ({ mode: "dark" }));
// Actual product palettes and RN-web layout. Native sheet/Unistyles are a device gate.
vi.mock("react-native-unistyles", async () => {
  const { darkTheme, lightTheme } = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? darkTheme : lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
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
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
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

const workspace = {
  serverId: "office",
  name: "Harbor Kitchen",
  currentBranch: null,
  workspaceDirectory: "/Users/test/Documents/Amble Projects/Harbor Kitchen",
  workspaceDirectoryLabel: "~/Documents/Amble Projects/Harbor Kitchen",
  diffStat: null,
} as SidebarWorkspaceEntry;
const triggerStyle = { width: 220, height: 36 };

test("workspace details paint and receive clicks above the app preview", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(1100, 760);
  document.body.style.margin = "0";
  const container = document.createElement("div");
  // The app screen and resident guest are separate stacking contexts.
  container.style.cssText = "position:relative;z-index:0;width:220px;margin-top:120px";
  document.body.append(container);
  const preview = document.createElement("iframe");
  preview.title = "Live app preview";
  preview.srcdoc = '<body style="background:#ece8db"><button>Preview action</button></body>';
  preview.style.cssText = `position:fixed;left:224px;top:0;width:700px;height:760px;border:0;z-index:${WEB_SURFACE_PLANE.browser}`;
  document.body.append(preview);
  const root = createRoot(container);
  const outside = document.createElement("button");
  outside.textContent = "Outside workspace";
  outside.style.cssText = "position:fixed;left:0;bottom:0";
  document.body.append(outside);
  try {
    await act(async () =>
      root.render(
        <WorkspaceHoverCard workspace={workspace} prHint={null} isDragging={false}>
          <button type="button" style={triggerStyle}>
            Harbor Kitchen workspace
          </button>
        </WorkspaceHoverCard>,
      ),
    );
    await page.getByRole("button", { name: "Harbor Kitchen workspace" }).hover();
    const card = page.getByTestId("workspace-hover-card");
    await expect.element(card).toBeVisible();
    const path = page.getByRole("button", { name: "workspace.hoverCard.copyPath" });
    const element = path.element() as HTMLElement;
    await expect.poll(() => element.getBoundingClientRect().left).toBeGreaterThanOrEqual(224);
    const bounds = element.getBoundingClientRect();
    const target = document.elementFromPoint(
      bounds.left + bounds.width / 2,
      bounds.top + bounds.height / 2,
    );
    expect(element.contains(target)).toBe(true);
    await path.click();
    expect(copied).toHaveBeenCalledWith(workspace.workspaceDirectory);
    await expect.element(page.getByText("Robinson's MacBook Air")).toBeVisible();
    await page.screenshot({
      path: "../../../../output/direct-pairing-popup-20260913/project-details-overlay.png",
    });
    await act(async () => {
      await page.getByRole("button", { name: "Outside workspace" }).hover();
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    await expect.element(card).not.toBeInTheDocument();
    expect(preview.isConnected).toBe(true);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    preview.remove();
    outside.remove();
    document.getElementById("overlay-root")?.remove();
  }
});
