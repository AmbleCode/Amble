/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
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
  sourceProps: null as null | { serverId: string; workspaceId: string },
  remoteProps: null as null | {
    serverId: string;
    workspaceId: string;
    autoStart?: boolean;
    onOpenSource?: (location: WorkspaceFileLocation) => void;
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
vi.mock("./native-build-destination", () => ({
  NativeBuildDestination: (props: {
    serverId: string;
    workspaceId: string;
    children: React.ReactNode;
    renderPreview(input: object): React.ReactNode;
  }) => {
    fixture.sourceProps = props;
    return (
      <>
        {props.children}
        {props.renderPreview({
          serverId: "mac",
          workspaceId: "mac-workspace",
          projectId: "mac-project",
          autoStart: true,
          onAutoStartConsumed: () => {},
        })}
      </>
    );
  },
}));
vi.mock("./native-panel", () => ({
  NativePreviewStartPanel: (props: {
    serverId: string;
    workspaceId: string;
    onOpenSource?: (location: WorkspaceFileLocation) => void;
  }) => {
    if (props.serverId === "mac") fixture.remoteProps = props;
    return props.serverId === "mac" ? (
      <button type="button" onClick={openMacIssue}>
        Open Mac issue
      </button>
    ) : (
      <span>Local preview</span>
    );
  },
}));

function openMacIssue() {
  fixture.remoteProps?.onOpenSource?.({ path: "ios/App.swift", lineStart: 8, columnStart: 3 });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fixture.remoteProps = null;
  fixture.sourceProps = null;
});

test("connected diagnostics reveal source through the selected Mac workspace owner", () => {
  const view = render(
    <NativePreviewScreen
      serverId="windows"
      workspaceId="source-workspace"
      projectId="source-project"
    />,
  );
  expect(fixture.sourceProps).toMatchObject({
    serverId: "windows",
    workspaceId: "source-workspace",
  });
  expect(fixture.remoteProps).toMatchObject({
    serverId: "mac",
    workspaceId: "mac-workspace",
    autoStart: true,
  });
  fireEvent.click(view.getByText("Open Mac issue"));
  const workspaceKey = buildWorkspaceTabPersistenceKey({
    serverId: "mac",
    workspaceId: "mac-workspace",
  });
  expect(fixture.openTab).toHaveBeenCalledWith({
    workspaceKey,
    target: createWorkspaceFileTabTarget({ path: "ios/App.swift", lineStart: 8, columnStart: 3 }),
    intent: "reveal",
    placement: "focused",
  });
  expect(fixture.focusTab).toHaveBeenCalledWith(workspaceKey, "file-tab");
  expect(fixture.push).toHaveBeenCalledWith(buildHostWorkspaceRoute("mac", "mac-workspace"));
  expect(view.getByText("Local preview")).toBeTruthy();
});

test("a hidden connected preview cannot navigate another selected workspace", () => {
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
  act(() => fixture.remoteProps?.onOpenSource?.({ path: "ios/App.swift", lineStart: 8 }));
  expect(fixture.openTab).not.toHaveBeenCalled();
  expect(fixture.push).not.toHaveBeenCalled();
});
