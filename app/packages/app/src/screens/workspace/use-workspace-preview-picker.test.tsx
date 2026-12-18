/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { useWorkspacePreviewPicker } from "./use-workspace-preview-picker";

vi.mock("@/features/app-development/app-preview", () => ({
  isWorkspacePreviewPickerVisible: (active: boolean, requested: string, key: string) =>
    active && requested === key,
  WorkspacePreviewPicker: () => null,
}));

afterEach(cleanup);

const input = {
  serverId: "host",
  workspaceId: "workspace",
  active: true,
  scriptCount: 1,
  onServiceStarted: () => {},
};

test("offers no Previews action without scripts", () => {
  const { result } = renderHook(() => useWorkspacePreviewPicker({ ...input, scriptCount: 0 }));
  expect(result.current.open).toBeUndefined();
  expect(result.current.sheet).toBeNull();
});

test("the menu action opens the workspace's Previews sheet", () => {
  const { result } = renderHook(() => useWorkspacePreviewPicker(input));
  expect(result.current.sheet).toBeNull();
  act(() => result.current.open?.());
  const sheet = result.current.sheet as ReactElement<{ visible: boolean; workspaceId: string }>;
  expect(sheet.props).toMatchObject({ visible: true, workspaceId: "workspace" });
});

test("keeps the sheet hidden while another route is on screen", () => {
  const { result } = renderHook(() => useWorkspacePreviewPicker({ ...input, active: false }));
  act(() => result.current.open?.());
  const sheet = result.current.sheet as ReactElement<{ visible: boolean }>;
  expect(sheet.props.visible).toBe(false);
});
