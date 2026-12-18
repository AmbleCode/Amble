/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { RetainedPanel } from "@/components/retained-panel";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { createWorkspaceFileTabTarget, type WorkspaceFileLocation } from "@/workspace/file-open";
import { NativePreviewScreen } from "./native-preview-screen";

const fixture = vi.hoisted(() => ({
  push: vi.fn(),
  openTab: vi.fn(() => "file-tab"),
  focusTab: vi.fn(),
  panelProps: null as null | {
    serverId: string;
    workspaceId: string;
    onConnectedOpenSource?: (
      location: WorkspaceFileLocation,
      peer: { serverId: string; workspaceId: string; projectId: string },
    ) => void;
  },
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: fixture.push }) }));
vi.mock("@/runtime/host-features", () => ({
  useHostFeatureAvailabilityMap: (hosts: string[]) => new Map(hosts.map((host) => [host, true])),
}));
vi.mock("@/stores/workspace-layout-store", () => ({
  FOCUSED_PANE_PLACEMENT: "focused",
  useWorkspaceLayoutStore: {
    getState: () => ({ openTab: fixture.openTab, focusTab: fixture.focusTab }),
  },
}));
vi.mock("./native-status", () => ({ NativeEmptyState: () => null, NativeStatusIcon: () => null }));
vi.mock("./native-connected-publish", () => ({ NativeConnectedPublish: () => null }));
vi.mock("./native-panel", () => ({
  NativePreviewStartPanel: (props: NonNullable<typeof fixture.panelProps>) => {
    fixture.panelProps = props;
    return <span>Native preview panel</span>;
  },
}));

const peer = { serverId: "mac", workspaceId: "mac-workspace", projectId: "mac-project" };
const location = { path: "ios/App.swift", lineStart: 8, columnStart: 3 };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fixture.panelProps = null;
});

test("connected diagnostics reveal source through the selected connected workspace owner", () => {
  const view = render(
    <NativePreviewScreen
      serverId="windows"
      workspaceId="source-workspace"
      projectId="source-project"
      previewId="preview-a"
    />,
  );
  expect(fixture.panelProps).toMatchObject({
    serverId: "windows",
    workspaceId: "source-workspace",
    projectId: "source-project",
    previewId: "preview-a",
  });
  expect(view.getByText("Native preview panel")).toBeTruthy();
  act(() => fixture.panelProps?.onConnectedOpenSource?.(location, peer));
  const workspaceKey = buildWorkspaceTabPersistenceKey({
    serverId: "mac",
    workspaceId: "mac-workspace",
  });
  expect(fixture.openTab).toHaveBeenCalledWith({
    workspaceKey,
    target: createWorkspaceFileTabTarget(location),
    intent: "reveal",
    placement: "focused",
  });
  expect(fixture.focusTab).toHaveBeenCalledWith(workspaceKey, "file-tab");
  expect(fixture.push).toHaveBeenCalledWith(buildHostWorkspaceRoute("mac", "mac-workspace"));
});

test("a hidden native panel cannot navigate another selected workspace", () => {
  const view = render(
    <RetainedPanel active>
      <NativePreviewScreen
        serverId="windows"
        workspaceId="source-workspace"
        projectId="source-project"
      />
    </RetainedPanel>,
  );
  view.rerender(
    <RetainedPanel active={false}>
      <NativePreviewScreen
        serverId="windows"
        workspaceId="source-workspace"
        projectId="source-project"
      />
    </RetainedPanel>,
  );
  act(() => fixture.panelProps?.onConnectedOpenSource?.(location, peer));
  expect(fixture.openTab).not.toHaveBeenCalled();
  expect(fixture.push).not.toHaveBeenCalled();
});
