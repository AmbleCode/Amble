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
  compact: false,
  scriptCount: 1,
  onServiceStarted: () => {},
};

test.each([
  ["on a phone", { compact: true }],
  ["without scripts", { scriptCount: 0 }],
])("offers no Previews action %s", (_name, change) => {
  const { result } = renderHook(() => useWorkspacePreviewPicker({ ...input, ...change }));
  expect(result.current.open).toBeUndefined();
  expect(result.current.sheet).toBeNull();
});

test("the desktop action opens the workspace's Previews sheet", () => {
  const { result } = renderHook(() => useWorkspacePreviewPicker(input));
  expect(result.current.sheet).toBeNull();
  act(() => result.current.open?.());
  const sheet = result.current.sheet as ReactElement<{ visible: boolean; workspaceId: string }>;
  expect(sheet.props).toMatchObject({ visible: true, workspaceId: "workspace" });
});
