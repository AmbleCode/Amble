/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useSidebarNavItems } from "./use-sidebar-nav-items";

const layout = vi.hoisted(() => ({ compact: false }));

vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => layout.compact }));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { sidebarNavItems: [], sidebarFooterItems: [] },
    updateSettings: vi.fn(),
  }),
}));
vi.mock("@/plugins/registry", () => {
  const plugins = ["amble-design", "video-editor"].map((id) => ({
    id,
    serverId: "host",
    locale: "en",
    i18n: { resolve: (text: string) => text },
    legacySidebarItems: [],
    sidebarItems: { header: [{ id: "open", title: id }], footer: [] },
  }));
  return { useInstalledPlugins: () => plugins };
});

function pluginKeys() {
  const { result } = renderHook(() => useSidebarNavItems("header"));
  return result.current.items.filter((item) => item.kind === "plugin").map((item) => item.key);
}

test("the phone layout lists no Amble Design entry; wide layouts keep it", () => {
  layout.compact = true;
  expect(pluginKeys()).toEqual(["plugin:video-editor:open"]);

  layout.compact = false;
  expect(pluginKeys()).toEqual(["plugin:amble-design:open", "plugin:video-editor:open"]);
});
