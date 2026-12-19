import React, { act, type ElementType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { openExternalUrl } from "@/utils/open-external-url";
import { PluginGalleryPage } from "./gallery-page";

vi.mock("react-native-unistyles", async () => {
  const { darkTheme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: unknown) => (typeof factory === "function" ? factory(darkTheme) : factory),
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    },
    withUnistyles:
      (Component: ElementType, mapping?: (theme: unknown) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) => (
        <Component {...mapping?.(darkTheme)} {...uniProps?.(darkTheme)} {...props} />
      ),
    useUnistyles: () => ({
      theme: darkTheme,
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", getTheme: () => darkTheme },
  };
});
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn(async () => undefined) }));
vi.mock("@/runtime/host-features", () => ({ useHostFeature: () => true }));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeIsConnected: () => true }));
vi.mock("@/plugins/registry", () => ({ useInstalledPlugins: () => [] }));
vi.mock("@/features/navigation/settings-timing", () => ({
  useSectionContentReport: () => undefined,
}));
vi.mock("@/components/markdown/parser-ready", () => ({ preloadMarkdownParser: () => undefined }));
vi.mock("./queries", () => ({
  useLivePluginList: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  usePluginDirectory: () => ({ query: { data: undefined } }),
}));
vi.mock("./browse-tab", () => ({ BrowseTab: () => null }));
vi.mock("./installed-tab", () => ({ InstalledTab: () => null }));
vi.mock("./community/community-tab", () => ({ CommunityTab: () => null }));
vi.mock("./install-sheet", () => ({ InstallPluginSheet: () => null }));
vi.mock("./plugins-off-alert", () => ({ PluginsOffAlert: () => null }));

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  await i18n.changeLanguage("en");
  container = document.createElement("div");
  container.style.padding = "16px";
  container.style.background = "#181b1a";
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

test.each([
  ["desktop", 1280],
  ["phone", 390],
])("shows a submit link on every plugin tab at %s width", async (name, width) => {
  await page.viewport(width, 844);
  await act(async () => root.render(<PluginGalleryPage serverId="host" />));

  for (const tab of ["browse", "community", "installed"]) {
    await act(async () => {
      await page.getByTestId(`plugin-tab-${tab}`).click();
    });
    const link = page.getByTestId("plugin-submit-link");
    await expect.element(link).toHaveTextContent("Submit a plugin");
    const box = link.element().getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width);
  }
  await page.screenshot({ path: `../../../.vitest-screenshots/submit-plugin-${name}.png` });

  await act(async () => {
    await page.getByTestId("plugin-submit-link").click();
  });
  expect(openExternalUrl).toHaveBeenLastCalledWith(
    "https://github.com/AmbleCode/amble-plugins/issues/new?template=submit-plugin.yml",
  );
});
