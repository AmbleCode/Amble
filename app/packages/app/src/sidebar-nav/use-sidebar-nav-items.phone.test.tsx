/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useSidebarNavItems } from "./use-sidebar-arrangement";

const layout = vi.hoisted(() => ({ compact: false }));

vi.mock("@/constants/layout", () => ({ useIsCompactFormFactor: () => layout.compact }));
vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({
    settings: { sidebarNavItems: [], sidebarFooterItems: [] },
    updateSettings: vi.fn(),
  }),
}));
vi.mock("@/plugins/registry", () => {
  const plugins = ["amble-design", "video-editor", "notebooks"].map((id) => ({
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

test("the phone layout lists no Amble Design or Video editor entry; wide layouts keep them", () => {
  layout.compact = true;
  expect(pluginKeys()).toEqual(["plugin:notebooks:open"]);

  layout.compact = false;
  expect(pluginKeys()).toEqual([
    "plugin:amble-design:open",
    "plugin:video-editor:open",
    "plugin:notebooks:open",
  ]);
});
