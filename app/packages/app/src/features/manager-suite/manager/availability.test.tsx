/** @vitest-environment jsdom */
import React, { type ComponentType } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const fixture = vi.hoisted(() => ({ development: false }));
vi.mock("@/constants/build-profile", () => ({
  get isDevelopmentBuild() {
    return fixture.development;
  },
}));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ serverId: "host", workspaceId: "workspace" }),
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect" data-href={href} />,
}));
vi.mock("@/utils/host-routes", () => ({
  buildHostRootRoute: (serverId: string) => `/h/${serverId}`,
  buildHostWorkspaceRoute: (serverId: string, workspaceId: string) =>
    `/h/${serverId}/workspace/${workspaceId}`,
}));
vi.mock("@/components/host-route-bootstrap-boundary", () => ({
  HostRouteBootstrapBoundary: () => <div data-testid="screen" />,
}));
// The boundary stub never renders its children, so the screens themselves are not loaded.
vi.mock("@/features/manager-suite/manager/page/index", () => ({ ManagerPage: () => null }));
vi.mock("@/features/manager-suite/manager/project/index", () => ({
  ManagerContextScreen: () => null,
}));
vi.mock("@/screens/workspace/workspace-screen", () => ({ WorkspaceScreen: () => null }));
vi.mock("@/features/agent-session/compare-implementations", () => ({
  ComparisonScreen: () => null,
}));
vi.mock("@/features/workspaces/workspace-management", () => ({
  WorkspaceToolsScreen: () => null,
  parseWorkspaceTool: () => undefined,
}));

afterEach(cleanup);

const routes: [string, () => Promise<{ default: ComponentType }>, string][] = [
  ["Manager", () => import("@/app/h/[serverId]/manager"), "/h/host"],
  ["Project description & sources", () => import("@/app/h/[serverId]/manager-context"), "/h/host"],
  [
    "Compare implementations",
    () => import("@/app/h/[serverId]/compare-implementations"),
    "/h/host/workspace/workspace",
  ],
  [
    "Workspace tools",
    () => import("@/app/h/[serverId]/workspace-tools"),
    "/h/host/workspace/workspace",
  ],
];

test.each(routes)("%s: a release build redirects its direct route", async (_name, load, href) => {
  fixture.development = false;
  vi.resetModules();
  const Route = (await load()).default;
  const view = render(<Route />);
  expect(view.getByTestId("redirect").getAttribute("data-href")).toBe(href);
  expect(view.queryByTestId("screen")).toBeNull();
});

test.each(routes)("%s: a development build opens its screen", async (_name, load) => {
  fixture.development = true;
  vi.resetModules();
  const Route = (await load()).default;
  const view = render(<Route />);
  expect(view.getByTestId("screen")).toBeTruthy();
  expect(view.queryByTestId("redirect")).toBeNull();
});

test.each([false, true])("every entry switch follows the build (%s)", async (development) => {
  fixture.development = development;
  vi.resetModules();
  const [manager, compare, context, tools] = await Promise.all([
    import("./availability"),
    import("@/features/agent-session/compare-implementations/availability"),
    import("@/features/knowledge-and-memory/project-context/shown"),
    import("@/features/workspaces/workspace-management/shown"),
  ]);
  expect([
    manager.MANAGER_ENABLED,
    compare.COMPARE_IMPLEMENTATIONS_ENTRY_ENABLED,
    context.PROJECT_CONTEXT_SHOWN,
    tools.WORKSPACE_TOOLS_SHOWN,
  ]).toEqual([development, development, development, development]);
});
