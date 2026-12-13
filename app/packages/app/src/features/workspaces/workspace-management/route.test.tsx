/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import WorkspaceToolsRoute from "@/app/h/[serverId]/workspace-tools";

vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <div data-testid="redirect">{href}</div>,
  useLocalSearchParams: () => ({ serverId: "host", workspaceId: "workspace", tool: "cleanup" }),
}));
vi.mock("@/components/host-route-bootstrap-boundary", () => ({
  HostRouteBootstrapBoundary: () => <div data-testid="screen" />,
}));
vi.mock("@/features/workspaces/workspace-management", () => ({
  WorkspaceToolsScreen: () => null,
  parseWorkspaceTool: () => "cleanup",
}));
vi.mock("@/utils/host-routes", () => ({
  buildHostWorkspaceRoute: (serverId: string, workspaceId: string) =>
    `/h/${serverId}/workspace/${workspaceId}`,
}));

afterEach(cleanup);

it("sends a Workspace tools link to its workspace while the screen is hidden", () => {
  render(<WorkspaceToolsRoute />);
  expect(screen.getByTestId("redirect").textContent).toBe("/h/host/workspace/workspace");
  expect(screen.queryByTestId("screen")).toBeNull();
});
