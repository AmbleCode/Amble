import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { ExtensionsCatalog } from "./section";
import { TeamsActionPanel, useTeamsSubtitle } from "./teams";
import { createRegistryClient } from "./public-registry";
import { fixtureRegistry } from "./fixtures.test-support";
import { VscodiumExtension } from "./vscodium";
import { darkTheme, lightTheme } from "@/styles/theme";
import type { DesktopHostBridge } from "@/desktop/host";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { builtExtensions } from "./built-catalog";
import { BuiltExtensionDetail } from "./entry-detail";
import { hasBuiltExtensionIcon } from "./built-icon";
import { openExternalUrl } from "@/utils/open-external-url";

// The reinstall prompt asks the host for its offers; these suites have no host.
vi.mock("./reinstall-prompt", () => ({ ReinstallPrompt: () => null }));
vi.mock("./use-installed-extensions", () => ({
  useInstalledExtensions: () => ({ state: { kind: "no-host" }, refresh: () => undefined }),
}));
vi.mock("./use-public-addons", () => ({
  usePublicAddons: () => ({ catalog: null, unavailable: false, refresh: () => undefined }),
}));
// Install and manage hooks reach the host runtime and the whole app graph; the flows here use a
// signed-out, computer-less Marketplace, which reports them as unsupported.
vi.mock("./use-addon-install", () => ({
  useAddonInstall: () => ({ supported: false, state: { kind: "idle" }, install: () => undefined }),
}));
vi.mock("./use-addon-manage", () => ({
  useAddonManage: () => ({
    supported: false,
    state: { kind: "idle" },
    setEnabled: () => undefined,
    remove: () => undefined,
  }),
}));
vi.mock("./use-release-downloads", () => ({
  useReleaseDownloads: () => ({
    downloads: {},
    missing: [],
    unavailable: false,
    checked: true,
    refresh: () => undefined,
  }),
}));

// Settings > Marketplace only checks whether Amble Design is loaded; this flow has no add-on runtime.

// The catalogue links into Settings; keep navigation inert for this isolated fixture.
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn() },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useLocalSearchParams: () => ({}),
  useGlobalSearchParams: () => ({}),
  usePathname: () => "/",
  useFocusEffect: () => undefined,
  useRootNavigationState: () => ({ key: "root" }),
  Redirect: () => null,
  Stack: Object.assign(() => null, { Screen: () => null, Protected: () => null }),
}));

vi.mock("react-native-svg", async () => {
  // Keep named exports: importActual unwraps optimized modules to their default export.
  const actual = await import(
    // @ts-expect-error The web-only package entry has no declaration file.
    "react-native-svg/lib/module/elements.web.js"
  );
  const reactModule = await import("react");
  const element = (tag: "svg" | "circle" | "g" | "path" | "defs" | "linearGradient" | "stop") => {
    function SvgElement({
      children,
      testID,
      ...props
    }: React.SVGProps<SVGSVGElement> & { testID?: string }) {
      return reactModule.createElement(tag, { ...props, "data-testid": testID }, children);
    }
    SvgElement.displayName = `SvgTest(${tag})`;
    return SvgElement;
  };
  return {
    // Retain exports used by transitive UI such as edge fades and provider icons.
    ...actual,
    default: element("svg"),
    Circle: element("circle"),
    G: element("g"),
    Path: element("path"),
    Defs: element("defs"),
    LinearGradient: element("linearGradient"),
    Stop: element("stop"),
    SvgXml: () => null,
  };
});

vi.mock("expo-sharing", () => ({}));
vi.mock("@/utils/app-version", () => ({ resolveAppVersion: () => "0.1.6" }));

vi.mock("@getpaseo/highlight", async (importOriginal) => ({
  // The factory must list every export the transitive UI imports; keep the real ones.
  ...(await importOriginal<typeof import("@getpaseo/highlight")>()),
  darkHighlightColors: {},
  lightHighlightColors: {},
}));
vi.mock("@/utils/open-external-url", () => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: fixture.t }),
}));
const fixture = vi.hoisted(() => ({
  mode: "dark",
  t: (key: string, values: Record<string, string | number> = {}) =>
    (key === "uiRecovery.noMatchingAddons" ? "No add-ons match these filters." : key).replace(
      /\{\{(\w+)\}\}/gu,
      (_match, name: string) => String(values[name]),
    ),
}));

test.each([
  [390, "dark"],
  [1280, "light"],
] as const)("Add-ons empty search recovery at %spx %s", async (width, mode) => {
  fixture.mode = mode;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  const theme = mode === "dark" ? darkTheme : lightTheme;
  Object.assign(container.style, {
    minHeight: "900px",
    padding: "16px",
    backgroundColor: theme.colors.surface1,
    boxSizing: "border-box",
  });
  document.body.append(container);
  const root = createRoot(container);
  const client = createRegistryClient(async () => new Response(JSON.stringify(fixtureRegistry())));
  try {
    await act(async () =>
      root.render(<ExtensionsCatalog client={client} categories={["addon"]} />),
    );
    await page.getByRole("textbox", { name: "Search extensions" }).fill("no-addon-has-this-name");
    await expect.element(page.getByText("No add-ons match these filters.")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/addons-empty-${width}-${mode}.png`,
    });
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await expect.element(page.getByText("VSCodium IDE", { exact: true })).toBeVisible();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

// Touch sizing (44) in the compact layout; pointer sizing (32) from md up (control-sizing.ts).
const minControlHeight = (width: number) => (width < 600 ? 44 : 32);

const publishedDownload = {
  url: "https://github.com/AmbleCode/amble-releases/releases/download/v0.1.8/terminal-appearance-0.1.0-preview.1.zip",
  sha256: "a".repeat(64),
  checksums:
    "https://github.com/AmbleCode/amble-releases/releases/download/v0.1.8/SHA256SUMS-extensions.txt",
};

test.each([390, 1024])("published extension downloads and checksums fit %ipx", async (width) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await page.viewport(width, 900);
  const container = document.createElement("div");
  Object.assign(container.style, { width: `${width}px`, padding: "16px", boxSizing: "border-box" });
  document.body.append(container);
  const root = createRoot(container);
  const entry = builtExtensions.find((item) => item.id === "terminal-appearance")!;
  const download = publishedDownload;
  try {
    for (const mode of ["dark", "light"]) {
      fixture.mode = mode;
      await act(async () =>
        root.render(
          <BuiltExtensionDetail
            key={mode}
            entry={entry}
            subtitle="Version 0.1.0-preview.1 · Apache-2.0"
            download={download}
            downloadStatus="ready"
            installed={{ kind: "unknown" }}
            onBack={() => undefined}
            showBack={false}
            heading={false}
          />,
        ),
      );
      expect(container.textContent).toContain("Available to download");
      expect(container.textContent).not.toContain("Download not published");
      expect(container.textContent).toContain("Version 0.1.0-preview.1");
      const buttons = [...container.querySelectorAll<HTMLElement>('[role="button"]')];
      expect(buttons.map((button) => button.textContent)).toContain("Verify checksum");
      for (const button of buttons)
        expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(
          minControlHeight(width),
        );
      await page.screenshot({
        path: `../../../../.vitest-screenshots/extensions-download-${mode}-${width}.png`,
        element: container,
      });
      await act(async () =>
        buttons.find((button) => button.textContent === "Download extension")!.click(),
      );
      expect(openExternalUrl).toHaveBeenCalledWith(download.url);
      await act(async () =>
        buttons.find((button) => button.textContent === "Verify checksum")!.click(),
      );
      expect(openExternalUrl).toHaveBeenCalledWith(download.checksums);
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.mocked(openExternalUrl).mockClear();
  }
});
const teamsHost = vi.hoisted(() => ({
  version: "0.1.6",
  features: { ambleTeams: true },
  permissions: ["daemon.manage"],
}));

// Real product palettes and RN-web layout; native Unistyles registration is a device gate.
vi.mock("react-native-unistyles", async () => {
  const palettes = await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? palettes.darkTheme : palettes.lightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({ theme: current(), rt: {} }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      create: (styles: Styles | ((theme: ReturnType<typeof current>) => Styles)) =>
        new Proxy(
          {},
          {
            get: (_target, key: string) =>
              typeof styles === "function" ? styles(current())[key] : styles[key],
          },
        ),
    },
    withUnistyles: (
      Component: React.ElementType,
      mapping?: (theme: ReturnType<typeof current>) => object,
    ) =>
      function Themed({
        uniProps,
        ...props
      }: {
        uniProps?: (theme: ReturnType<typeof current>) => object;
      }) {
        return React.createElement(Component, {
          ...props,
          ...mapping?.(current()),
          ...uniProps?.(current()),
        });
      },
  };
});

vi.mock("@/stores/session-store", async (importOriginal) => ({
  // Marketplace modules import the descriptor normalizers; keep every real export.
  ...(await importOriginal<typeof import("@/stores/session-store")>()),
  useSessionStore: Object.assign(
    (selector: (state: unknown) => unknown) =>
      selector({ sessions: { "test-host": { serverInfo: teamsHost } } }),
    {
      // Module-level draft garbage collection reads the store; an empty one is enough.
      getState: () => ({ sessions: {} }),
    },
  ),
}));

function createIdeBridge(vscodium: NonNullable<DesktopHostBridge["extensions"]>["vscodium"]) {
  return { vscodium };
}

test("hidden retained Extensions panels pause IDE reads and refresh when revealed", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const request = vi.fn(async () => ({
    id: "vscodium" as const,
    version: "1",
    phase: "running" as const,
    installed: true,
    downloadedBytes: 0,
    downloadBytes: 100,
  }));
  const bridge = createIdeBridge(request);
  const render = (visible: boolean) =>
    act(async () =>
      root.render(
        <PanelVisibilityProvider visible={visible}>
          <VscodiumExtension bridge={bridge} />
        </PanelVisibilityProvider>,
      ),
    );
  try {
    await render(false);
    expect(request).not.toHaveBeenCalled();
    await render(true);
    expect(request).toHaveBeenCalledOnce();
    await render(false);
    await new Promise((resolve) => setTimeout(resolve, 1600));
    expect(request).toHaveBeenCalledOnce();
    await render(true);
    expect(request).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("IDE is running on this computer");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

test.each([390, 1024])(
  "extension browsing and details fit %ipx in both product themes",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1800);
    document.body.style.margin = "0";
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    container.style.boxSizing = "border-box";
    container.style.padding = "16px";
    document.body.append(container);
    const root = createRoot(container);
    const client = createRegistryClient(
      async () =>
        new Response(JSON.stringify(fixtureRegistry()), {
          headers: { "content-type": "text/plain" },
        }),
    );
    function verifyLayout() {
      const bounds = container.getBoundingClientRect();
      expect(container.scrollWidth).toBeLessThanOrEqual(width);
      for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
        expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(
          minControlHeight(width),
        );
        expect(button.getBoundingClientRect().left).toBeGreaterThanOrEqual(bounds.left);
        expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right + 1);
        expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth + 1);
      }
    }
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        container.style.backgroundColor = mode === "dark" ? "#151a19" : "#ffffff";
        await act(async () => root.render(<ExtensionsCatalog key={mode} client={client} />));
        await expect.poll(() => container.textContent).toContain("Example Tools");
        for (const entry of builtExtensions) expect(container.textContent).toContain(entry.name);
        verifyLayout();
        for (const entry of builtExtensions.filter(
          (item) => item.id !== "amble-teams" && hasBuiltExtensionIcon(item.id),
        )) {
          await expect
            .poll(() => {
              const image = container.querySelector<HTMLImageElement>(
                `[data-testid="extension-icon-${entry.id}"] img`,
              );
              return image?.complete && image.naturalWidth === 128;
            })
            .toBe(true);
        }
        await page.screenshot({
          path: `../../../../.vitest-screenshots/extensions-${mode}-${width}-list.png`,
          element: container,
        });
        await act(async () =>
          container
            .querySelector<HTMLElement>('[aria-label="View details: Example Tools"]')!
            .click(),
        );
        expect(container.textContent).toContain("Tested Amble versions: 0.1.1");
        verifyLayout();
        await page.screenshot({
          path: `../../../../.vitest-screenshots/extensions-${mode}-${width}-details.png`,
          element: container,
        });
        const install = [...container.querySelectorAll<HTMLElement>('[role="button"]')].find(
          (button) => button.textContent === "Install unavailable",
        );
        expect(install?.getAttribute("aria-disabled")).toBe("true");
      }
    } finally {
      client.close();
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

const teamsEntry = builtExtensions.find((item) => item.id === "amble-teams")!;
const TEAMS_PANEL = <TeamsActionPanel serverId="test-host" />;
function TeamsDetail() {
  const subtitle = useTeamsSubtitle();
  return (
    <BuiltExtensionDetail
      entry={teamsEntry}
      subtitle={subtitle}
      downloadStatus="ready"
      installed={{ kind: "unknown" }}
      serverId="test-host"
      onBack={() => undefined}
      showBack={false}
      heading={false}
      panel={TEAMS_PANEL}
    />
  );
}

test.each([390, 1024])(
  "Amble Teams detail keeps its identity and one set of actions at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 900);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width}px`,
      padding: "16px",
      boxSizing: "border-box",
    });
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        await act(async () => root.render(<TeamsDetail key={mode} />));
        expect(container.textContent).toContain("Amble Teams");
        expect(container.textContent).toContain("Preview 0.1.0-preview.3");
        expect(container.textContent).toContain("Requires Amble 0.1.6 and Teams host support");
        expect(container.textContent).toContain("Available to download");
        expect(container.textContent).toContain(
          "Downloading does not install or enable trusted code.",
        );
        const icon = container.querySelector<SVGSVGElement>('[data-testid="amble-teams-icon"]');
        const theme = mode === "dark" ? darkTheme : lightTheme;
        expect(icon).not.toBeNull();
        expect(icon?.getAttribute("viewBox")).toBe("4 2 16 20");
        expect(icon?.getBoundingClientRect().width).toBe(theme.iconSize.lg);
        expect(icon?.querySelectorAll("path")).toHaveLength(4);
        expect(icon?.querySelectorAll("circle")).toHaveLength(3);
        expect(icon?.querySelector("g")?.getAttribute("stroke")).toBe(theme.colors.foreground);
        expect(icon?.querySelector('circle[cx="12"]')?.getAttribute("fill")).toBe(
          theme.colors.accent,
        );
        expect(
          [...container.querySelectorAll<HTMLElement>('[role="button"]')].map(
            (button) => button.textContent,
          ),
        ).toEqual(["Download extension", "Installation instructions", "Show manual steps"]);
        expect(container.scrollWidth).toBeLessThanOrEqual(width);
        for (const button of container.querySelectorAll<HTMLElement>('[role="button"]')) {
          expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(
            minControlHeight(width),
          );
          expect(button.getBoundingClientRect().left).toBeGreaterThanOrEqual(
            container.getBoundingClientRect().left,
          );
          expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
            container.getBoundingClientRect().right + 1,
          );
        }
        await page.screenshot({
          path: `../../../../.vitest-screenshots/curated-teams-${mode}-${width}.png`,
          element: container,
        });
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([390, 1024])(
  "a Amble version outside the Teams range stays discoverable with truthful setup at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width}px`,
      padding: "16px",
      boxSizing: "border-box",
    });
    document.body.append(container);
    const root = createRoot(container);
    teamsHost.version = "0.3.0-test";
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        await act(async () => root.render(<TeamsDetail key={mode} />));
        expect(container.textContent).toContain("Amble Teams");
        expect(container.textContent).not.toContain("Available to download");
        expect(container.textContent).toContain("A compatible download is pending");
        // Requirements are part of the detail, not behind a disclosure.
        expect(container.textContent).toContain("excludes 0.1.8-test");
        expect(container.textContent).toContain("People tasks preview.6");
        expect(container.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/teams-test-release-${mode}-${width}.png`,
          element: container,
        });
      }
    } finally {
      teamsHost.version = "0.1.6";
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([390, 1024])(
  "a prerelease build inside the Teams range is offered the download at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width}px`,
      padding: "16px",
      boxSizing: "border-box",
    });
    document.body.append(container);
    const root = createRoot(container);
    teamsHost.version = "0.1.8-test";
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        await act(async () => root.render(<TeamsDetail key={mode} />));
        expect(container.textContent).toContain("Amble Teams");
        expect(container.textContent).toContain("Available to download");
        expect(container.textContent).not.toContain("compatible download is pending");
        // Requirements are part of the detail, not behind a disclosure.
        expect(container.textContent).toContain("excludes 0.1.8-test");
        expect(container.textContent).toContain("People tasks preview.6");
        expect(container.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/teams-test-release-${mode}-${width}.png`,
          element: container,
        });
      }
    } finally {
      teamsHost.version = "0.1.6";
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);

test.each([390, 1024])(
  "VSCodium installation controls reflect the desktop lifecycle at %ipx",
  async (width) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.appendChild(container);
    const root = createRoot(container);
    let phase: "available" | "installed" | "running" = "available";
    let version = "1.135.06055";
    const request = vi.fn(async ({ action }: { action: string }) => {
      if (action === "install") phase = "installed";
      if (action === "open") phase = "running";
      if (action === "stop") phase = "installed";
      if (action === "remove") phase = "available";
      return {
        id: "vscodium" as const,
        version,
        phase,
        installed: phase !== "available",
        downloadedBytes: 0,
        downloadBytes: version === "1.135.06055" ? 129574089 : 94038270,
      };
    });
    const bridge = createIdeBridge(request);
    const click = async (label: string) => {
      await act(async () => {
        const button = [...container.querySelectorAll<HTMLElement>('[role="button"]')].find(
          (node) => node.textContent === label,
        );
        expect(button).toBeDefined();
        button!.click();
      });
    };
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        phase = "available";
        version = "1.135.06055";
        request.mockClear();
        await act(async () => root.render(<VscodiumExtension key={mode} bridge={bridge} />));
        expect(request).toHaveBeenCalledWith({ action: "get" });
        expect(request).not.toHaveBeenCalledWith({ action: "install" });
        await click("Source and license");
        expect(openExternalUrl).toHaveBeenLastCalledWith(
          "https://github.com/VSCodium/vscodium/tree/1.135.06055",
        );
        version = "1.140.06880";
        await click("Download IDE");
        expect(container.textContent).toContain("Installed on this computer");
        expect(container.textContent).toContain("90 MB");
        await click("Source and license");
        expect(openExternalUrl).toHaveBeenLastCalledWith(
          "https://github.com/VSCodium/vscodium/tree/1.140.06880",
        );
        await click("Open IDE");
        expect(container.textContent).toContain("IDE is running on this computer");
        expect(container.textContent).not.toContain("Remove IDE");
        expect(container.scrollWidth).toBeLessThanOrEqual(width);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/vscodium-${mode}-${width}.png`,
          element: container,
        });
        await click("Close IDE");
        await click("Remove IDE");
        expect(container.textContent).toContain("Available to download");
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  },
);
