/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { useSidebarArrangement, useSidebarNavItems } from "./use-sidebar-arrangement";
import type { SidebarNavPreference } from "./model";

interface FixtureSettings {
  managerViewEnabled?: boolean;
  botEnabled?: boolean;
  sidebarNavItems: SidebarNavPreference[];
  sidebarFooterItems: SidebarNavPreference[];
}

const state = vi.hoisted(() => ({
  settings: null as unknown as FixtureSettings,
  updateSettings: vi.fn(),
}));

vi.mock("@/hooks/use-settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-settings")>();
  return {
    ...actual,
    useAppSettings: () => ({ settings: state.settings, updateSettings: state.updateSettings }),
  };
});
vi.mock("@/plugins/registry", () => ({ useInstalledPlugins: () => [] }));
vi.mock("@/plugins/sidebar-groups", () => ({ groupPluginSidebarItems: () => [] }));

beforeEach(() => {
  state.settings = {
    sidebarNavItems: [
      { key: "search", visible: true },
      { key: "dots", visible: true },
      { key: "library", visible: true },
      { key: "activity", visible: true },
      { key: "artifacts", visible: true },
      { key: "shared-apps", visible: true },
      { key: "history", visible: true },
      { key: "schedules", visible: true },
      { key: "new-workspace", visible: true },
    ],
    sidebarFooterItems: [],
  };
  state.updateSettings.mockReset().mockImplementation(async (updates) => {
    const patch =
      typeof updates === "function"
        ? updates(state.settings)
        : (updates as Partial<FixtureSettings>);
    state.settings = { ...state.settings, ...patch };
  });
});

/** Reorders a wide-layout header item through the arrangement, the way Settings › Sidebar does. */
function useHeaderMover() {
  const { arrangement, move } = useSidebarArrangement("wide");
  return (key: string, direction: "up" | "down") => {
    const item = arrangement.header.entries.find((entry) => entry.item.key === key)?.item;
    if (!item) throw new Error(`No header item ${key}`);
    move(arrangement.header, item, direction);
  };
}

function itemKeys(items: readonly { key: string }[]) {
  return items.map((item) => item.key);
}

test("Bots is always listed and a retained saved botEnabled value is ignored", async () => {
  for (const botsEnabled of [true, false]) {
    state.settings.botEnabled = botsEnabled;
    const { result } = renderHook(() => useSidebarNavItems("header"));
    expect(itemKeys(result.current.items)).toContain("dots");
    await act(async () => result.current.setVisible("dots", false));
    expect(state.settings.sidebarNavItems[1]).toEqual({ key: "dots", visible: false });
    state.settings.sidebarNavItems[1] = { key: "dots", visible: true };
  }
});

test("a saved order that lists manager loads without a Manager row and keeps the entry", async () => {
  state.settings = {
    ...state.settings,
    managerViewEnabled: true,
    sidebarNavItems: [
      { key: "search", visible: true },
      { key: "manager", visible: true },
      { key: "library", visible: true },
    ],
  };
  const { result, rerender } = renderHook(() => ({
    nav: useSidebarNavItems("header"),
    moveHeader: useHeaderMover(),
  }));
  expect(itemKeys(result.current.nav.items)).not.toContain("manager");
  expect(itemKeys(result.current.nav.items).slice(0, 2)).toEqual(["search", "library"]);
  await act(async () => result.current.moveHeader("library", "up"));
  rerender();
  expect(itemKeys(result.current.nav.items).slice(0, 2)).toEqual(["library", "search"]);
  expect(state.settings.sidebarNavItems.map((item) => item.key)).toContain("manager");
});

test("moving a row keeps Bots in its saved position", async () => {
  const { result, rerender } = renderHook(() => ({
    nav: useSidebarNavItems("header"),
    moveHeader: useHeaderMover(),
  }));
  expect(itemKeys(result.current.nav.items)).toContain("dots");

  await act(async () => {
    result.current.moveHeader("library", "up");
    await Promise.resolve();
  });
  rerender();

  expect(itemKeys(result.current.nav.items).slice(0, 3)).toEqual(["search", "library", "dots"]);
});

test("changing visibility keeps the Bots saved entry", async () => {
  const { result, rerender } = renderHook(() => useSidebarNavItems("header"));

  await act(async () => {
    result.current.setVisible("activity", false);
    await Promise.resolve();
  });
  rerender();

  expect(state.settings.sidebarNavItems[1]).toEqual({ key: "dots", visible: true });
  expect(result.current.items.find((item) => item.key === "activity")?.visible).toBe(false);
});
