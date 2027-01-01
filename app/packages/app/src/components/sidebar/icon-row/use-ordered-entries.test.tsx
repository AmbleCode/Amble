/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  settings: { sidebarIconOrder: [] as string[], sidebarIconsInMore: [] as string[] },
}));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: fixture.settings,
    updateSettings: async (change: (current: typeof fixture.settings) => object) => {
      fixture.settings = { ...fixture.settings, ...change(fixture.settings) };
    },
  }),
}));
import { useOrderedEntries } from "./use-ordered-entries";

afterEach(cleanup);

it("saves which icons the person keeps behind More, and brings them back", () => {
  const view = renderHook(() => useOrderedEntries([]));

  act(() => view.result.current.showOnBar("archived", false));
  act(() => view.result.current.showOnBar("archived", false));
  view.rerender();
  expect(fixture.settings.sidebarIconsInMore).toEqual(["archived"]);
  expect(view.result.current.inMore.has("archived")).toBe(true);

  act(() => view.result.current.showOnBar("archived", true));
  view.rerender();
  expect(view.result.current.inMore.has("archived")).toBe(false);
});
