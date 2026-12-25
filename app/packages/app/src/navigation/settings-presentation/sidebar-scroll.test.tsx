// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";

vi.mock("expo-router", () => ({
  useNavigation: vi.fn(),
  usePathname: vi.fn(),
  useRootNavigationState: vi.fn(),
}));
vi.mock("expo-router/react-navigation", () => ({ useIsFocused: vi.fn() }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("@/stores/panel-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/stores/panel-store")>()),
  usePanelStore: {},
}));
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  navigateToLastWorkspace: vi.fn(),
  useIsLastWorkspaceSelectionHydrated: vi.fn(),
  useLastWorkspaceSelection: vi.fn(),
}));

const { useSettingsSidebarScroll } = await import(".");

test("a content resize does not cut short the reader's own scroll", () => {
  const scrollTo = vi.fn();
  const { result } = renderHook(() => useSettingsSidebarScroll(true));
  Object.assign(result.current.ref, { current: { scrollTo } });

  result.current.onContentSizeChange();
  expect(scrollTo).toHaveBeenCalledTimes(1);

  result.current.onWheel();
  result.current.onContentSizeChange();
  expect(scrollTo).toHaveBeenCalledTimes(1);

  // Pressing a row navigates, so the saved position applies again.
  result.current.onPointerDown();
  result.current.onContentSizeChange();
  expect(scrollTo).toHaveBeenCalledTimes(2);
});
