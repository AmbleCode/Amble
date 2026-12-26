import React, { act, useState, type ElementType, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { i18n } from "@/i18n/i18next";
import { HostBadge } from "@/hosts/host-badge";
import { normalizeStoredHostAppearance, selectHostBadges, type HostIcon } from "@/hosts/appearance";
import { useSessionStore } from "@/stores/session-store";
import * as hostRuntime from "@/runtime/host-runtime";
import { identityForeground } from "@/styles/identity-colors";
import { darkTheme, lightTheme } from "@/styles/theme";
import type { HostProfile } from "@/types/host-connection";
import { HostAppearanceSection } from "./host-appearance-section";
import { toByteArray } from "base64-js";
import { HOST_ICON_ICO_FIXTURE } from "@/hosts/uploaded-icon.fixture";
import { readUploadedHostIcon } from "@/hosts/uploaded-icon";
import type { SelectedFile } from "@/attachments/selected-file";

const fixture = vi.hoisted(() => ({
  scheme: "dark" as "light" | "dark",
  setIcon: vi.fn(),
  error: vi.fn(),
  pickFiles: vi.fn<() => Promise<SelectedFile[] | null>>(),
}));
vi.mock("@/hooks/use-file-picker", () => ({
  useFilePicker: () => ({ pickFiles: fixture.pickFiles }),
}));

vi.mock("react-native-unistyles", async () => {
  const themes = await import("@/styles/theme");
  const theme = () => (fixture.scheme === "dark" ? themes.darkTheme : themes.lightTheme);
  return {
    StyleSheet: {
      create: (factory: unknown) =>
        typeof factory === "function"
          ? new Proxy(
              {},
              {
                get: (_target, key) => factory(theme())[key],
              },
            )
          : factory,
      absoluteFillObject: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    },
    withUnistyles:
      (Component: ElementType, mapping?: (theme: unknown) => object) =>
      ({ uniProps, ...props }: { uniProps?: (theme: unknown) => object }) => (
        <Component {...mapping?.(theme())} {...uniProps?.(theme())} {...props} />
      ),
    useUnistyles: () => ({
      theme: theme(),
      rt: { breakpoint: window.innerWidth < 720 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", getTheme: theme },
  };
});
// The runtime mock below loads the app's real module graph, so each module mock here must also
// provide the names the rest of that graph imports.
vi.mock("react-native-svg", async () => ({
  ...(await import("../../../test-stubs/react-native-svg-elements")),
  // @ts-expect-error Upstream exposes this web implementation without subpath declarations.
  ...(await import("react-native-svg/lib/module/elements.web.js")),
  SvgXml: () => null,
}));
vi.mock("@/components/rename-modal", () => ({ AdaptiveRenameModal: () => null }));
vi.mock("@/contexts/toast-context", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ error: fixture.error }),
  ToastApiProvider: () => null,
}));
vi.mock("@/hooks/use-is-local-daemon", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
  useLocalDaemonServerId: () => null,
  useIsLocalDaemon: () => false,
  primeLocalDaemonServerId: () => {},
}));
vi.mock("@/hooks/use-daemon-config", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useDaemonConfig: () => ({ config: { displayName: "Laptop" }, patchConfig: vi.fn() }),
}));
// Keep the runtime's real module graph intact without an importOriginal factory cycle.
vi.mock("@/runtime/host-runtime", { spy: true });
vi.mock("@/components/sidebar/display-preferences/model", () => ({
  useSidebarMetaPreferences: () => ({ rowItems: { host: true }, checksDisplay: "none" }),
}));

const original: HostProfile = {
  serverId: "host",
  label: "Laptop",
  platform: "windows",
  appearance: { color: "amber", badgeDisplay: "name" },
  lifecycle: {},
  connections: [{ id: "direct:host:6767", type: "directTcp", endpoint: "host:6767" }],
  preferredConnectionId: "direct:host:6767",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;

/** The preview's sidebar row reads app settings through a query client. */
async function show(node: ReactNode) {
  await act(async () =>
    root.render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>),
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  fixture.scheme = "dark";
  vi.mocked(hostRuntime.useHostRuntimeIsConnected).mockReturnValue(true);
  vi.mocked(hostRuntime.useHostMutations).mockReturnValue({
    setHostIcon: fixture.setIcon,
    setHostColor: vi.fn(),
    setHostBadgeDisplay: vi.fn(),
  } as unknown as ReturnType<typeof hostRuntime.useHostMutations>);
  fixture.setIcon.mockReset();
  fixture.error.mockReset();
  fixture.pickFiles.mockReset();
  document.body.style.margin = "0";
  container = document.createElement("div");
  container.style.cssText =
    "box-sizing:border-box;width:100%;max-width:760px;margin:0 auto;padding:16px";
  document.body.append(container);
  root = createRegistriesRoot(container);
  queryClient = new QueryClient();
  await show(<ReducedMotionConfig mode={ReduceMotion.Always} />);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  queryClient.clear();
  document.body.style.margin = "";
  document.body.style.backgroundColor = "";
  useSessionStore.setState({ sessions: {} });
});

const AUTO_OPTION = "Auto (matches this computer's system)";
const WINDOWS_PATH = /^M0,0H11/;

function reportMachineKind(machineKind: string) {
  useSessionStore.setState({
    sessions: { host: { serverInfo: { serverId: "host", machineKind } } },
  } as never);
}

function iconButton(value: string) {
  return page.getByRole("button", { name: `Icon, ${value}`, exact: true });
}

function menuItem(name: string) {
  return page.getByRole("menuitem", { name, exact: true });
}

/** The upload actions also carry the file limits, so their accessible name is longer. */
function uploadItem(name: "Upload your own…" | "Replace image…") {
  return page.getByRole("menuitem", { name: new RegExp(`^${name}`) });
}

async function pick(current: string, option: string) {
  await iconButton(current).click();
  await menuItem(option).click();
}

async function startUpload(current: string) {
  await iconButton(current).click();
  await uploadItem("Upload your own…").click();
}

function checkedItems(): string[] {
  return Array.from(document.querySelectorAll('[role="menuitem"][aria-checked="true"]')).map(
    (node) => node.textContent ?? "",
  );
}

function previewPath() {
  return previewSvg()?.querySelector("path")?.getAttribute("d");
}

function PreviewAndSidebar({ host }: { host: HostProfile }) {
  const badge = selectHostBadges({ hosts: [host], localServerId: null, enabled: true }).get(
    host.serverId,
  );
  return (
    <>
      <HostAppearanceSection host={host} />
      <div data-testid="sidebar-example">{badge ? <HostBadge badge={badge} /> : null}</div>
    </>
  );
}

function previewSvg() {
  // A glyph is a stub span that names its icon; an OS mark is a drawn svg.
  return container.querySelector('[data-testid="host-appearance-preview"] :is(svg, [data-icon])');
}

function sidebarSvg() {
  return container.querySelector('[data-testid="sidebar-example"] :is(svg, [data-icon])');
}

function withIcon(
  appearance: HostProfile["appearance"],
  icon: HostIcon | null,
): HostProfile["appearance"] {
  const { icon: _previous, ...rest } = appearance;
  return icon ? { ...rest, icon } : rest;
}

function appearanceHost(patch: Partial<HostProfile>): HostProfile {
  return { ...original, ...patch };
}

function UploadingHost() {
  const [host, setHost] = useState(original);
  fixture.setIcon.mockImplementation(async (_serverId: string, icon: HostIcon | null) => {
    setHost((current) => ({ ...current, appearance: withIcon(current.appearance, icon) }));
  });
  return <PreviewAndSidebar host={host} />;
}

function pickedIcon(): SelectedFile {
  return {
    fileName: "computer.ico",
    mimeType: "image/x-icon",
    readBytes: async () => toByteArray(HOST_ICON_ICO_FIXTURE),
  };
}

test.each([1440, 390])(
  "one Icon row goes from Auto by system to a glyph, an OS mark, an upload and back at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    // The computer also reports a machine kind: Auto still draws its system.
    reportMachineKind("laptop");
    fixture.pickFiles.mockResolvedValue([pickedIcon()]);
    await show(<UploadingHost />);
    await expect.element(iconButton("Auto (Windows)")).toBeVisible();
    expect(container.querySelectorAll('[data-testid="host-appearance-icon"]')).toHaveLength(1);
    expect(container.textContent).not.toContain("Icon image");
    expect(previewPath()).toMatch(WINDOWS_PATH);

    await iconButton("Auto (Windows)").click();
    await expect.element(menuItem(AUTO_OPTION)).toBeVisible();
    expect(checkedItems()).toEqual([AUTO_OPTION]);
    await page.screenshot({
      path: `../../../.vitest-screenshots/host-appearance-icon-menu-${width}.png`,
    });
    await menuItem("Laptop").click();
    await expect.element(iconButton("Laptop")).toBeVisible();
    expect(fixture.setIcon).toHaveBeenLastCalledWith("host", "laptop");
    expect(previewSvg()?.getAttribute("data-icon")).toBe("Laptop");

    await pick("Laptop", "macOS");
    await expect.element(iconButton("macOS")).toBeVisible();
    expect(fixture.setIcon).toHaveBeenLastCalledWith("host", "macos");
    await iconButton("macOS").click();
    await expect.element(menuItem("macOS")).toBeVisible();
    expect(checkedItems()).toEqual(["macOS"]);
    await uploadItem("Upload your own…").click();

    await expect.element(iconButton("Uploaded icon")).toBeVisible();
    const image = container.querySelector(
      '[data-testid="host-appearance-preview"] img',
    ) as HTMLImageElement;
    expect(image).not.toBeNull();
    await expect.poll(() => image.naturalWidth).toBe(32);
    expect(image.src).toBe(
      container.querySelector<HTMLImageElement>('[data-testid="sidebar-example"] img')?.src,
    );
    await page.screenshot({
      path: `../../../.vitest-screenshots/host-appearance-uploaded-${width}.png`,
    });

    await iconButton("Uploaded icon").click();
    await expect.element(menuItem("Uploaded icon")).toBeVisible();
    expect(checkedItems()).toEqual(["Uploaded icon"]);
    await page.screenshot({
      path: `../../../.vitest-screenshots/host-appearance-uploaded-menu-${width}.png`,
    });
    const saves = fixture.setIcon.mock.calls.length;
    await uploadItem("Replace image…").click();
    await expect.poll(() => fixture.setIcon.mock.calls.length).toBe(saves + 1);
    expect(fixture.setIcon.mock.lastCall?.[1]).toMatch(/^data:image\/png;base64,/);
    await expect.element(iconButton("Uploaded icon")).toBeEnabled();

    await pick("Uploaded icon", "Remove image");
    await expect.element(iconButton("Auto (Windows)")).toBeVisible();
    expect(fixture.setIcon).toHaveBeenLastCalledWith("host", null);
    expect(previewPath()).toMatch(WINDOWS_PATH);
    await iconButton("Auto (Windows)").click();
    await expect.element(uploadItem("Upload your own…")).toBeVisible();
    expect(menuItem("Remove image").query()).toBeNull();
    expect(menuItem("Uploaded icon").query()).toBeNull();
  },
);

test("choosing Auto again clears a chosen glyph and restores the system icon", async () => {
  await show(<UploadingHost />);
  await pick("Auto (Windows)", "Laptop");
  await pick("Laptop", AUTO_OPTION);
  await expect.element(iconButton("Auto (Windows)")).toBeVisible();
  expect(fixture.setIcon).toHaveBeenLastCalledWith("host", null);
  expect(previewPath()).toMatch(WINDOWS_PATH);
  expect(previewSvg()?.outerHTML).toBe(sidebarSvg()?.outerHTML);
});

const uploadedDataUrl = readUploadedHostIcon(
  "computer.ico",
  toByteArray(HOST_ICON_ICO_FIXTURE),
).dataUrl;

test.each([
  ["nothing chosen", {}, "Auto (Windows)", AUTO_OPTION],
  ["the old automatic value", { icon: "automatic" }, "Auto (Windows)", AUTO_OPTION],
  ["the old monitor value", { icon: "monitor" }, "Desktop", "Desktop"],
  ["a chosen glyph", { icon: "cloud" }, "Cloud", "Cloud"],
  ["a chosen OS mark", { icon: "linux" }, "Linux", "Linux"],
  ["an uploaded image", { icon: uploadedDataUrl }, "Uploaded icon", "Uploaded icon"],
  [
    "the old uploaded object",
    { icon: { type: "uploaded", dataUrl: uploadedDataUrl } },
    "Uploaded icon",
    "Uploaded icon",
  ],
  ["a newer build's icon", { icon: "spaceship" }, "Auto (Windows)", AUTO_OPTION],
])("a saved appearance with %s keeps its choice", async (_name, saved, label, checked) => {
  const appearance = normalizeStoredHostAppearance({
    color: "amber",
    badgeDisplay: "name",
    ...saved,
  });
  const host = appearanceHost({ appearance });
  await show(<HostAppearanceSection host={host} />);
  await iconButton(label).click();
  await expect.element(menuItem(checked)).toBeVisible();
  expect(checkedItems()).toEqual([checked]);
  expect(fixture.setIcon).not.toHaveBeenCalled();
});

test("cancelled and invalid uploads preserve the chosen icon", async () => {
  await show(<UploadingHost />);
  fixture.pickFiles.mockResolvedValue(null);
  await startUpload("Auto (Windows)");
  await expect.element(iconButton("Auto (Windows)")).toBeEnabled();
  expect(fixture.setIcon).not.toHaveBeenCalled();
  const invalid = pickedIcon();
  invalid.fileName = "wrong.svg";
  fixture.pickFiles.mockResolvedValue([invalid]);
  await startUpload("Auto (Windows)");
  await expect.poll(() => fixture.error.mock.calls.length).toBe(1);
  expect(fixture.error.mock.calls[0]?.[0]).toContain("HOST_ICON_INVALID");
  expect(fixture.setIcon).not.toHaveBeenCalled();
});

test("leaving a computer discards its pending upload", async () => {
  let finish: (files: SelectedFile[] | null) => void = () => {};
  fixture.pickFiles.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await show(<HostAppearanceSection host={original} />);
  await startUpload("Auto (Windows)");
  await expect.element(iconButton("Uploading…")).toBeDisabled();
  const other = appearanceHost({ serverId: "other", label: "Other computer" });
  await show(<HostAppearanceSection host={other} />);
  await expect.element(iconButton("Auto (Windows)")).toBeEnabled();
  finish([pickedIcon()]);
  await act(async () => {});
  expect(fixture.setIcon).not.toHaveBeenCalled();
  expect(fixture.error).not.toHaveBeenCalled();
});

test.each([
  ["windows", "Windows"],
  ["macos", "macOS"],
  ["linux", "Linux"],
  [null, null],
] as const)("Auto previews the reported %s icon exactly as the sidebar", async (platform, name) => {
  const source = appearanceHost({ platform });
  await show(<PreviewAndSidebar host={source} />);
  await expect.element(iconButton(name ? `Auto (${name})` : "Auto")).toBeVisible();
  const sidebarIcon = sidebarSvg();
  expect(previewSvg()).not.toBeNull();
  expect(previewSvg()?.outerHTML).toBe(sidebarIcon?.outerHTML);
  if (platform) {
    expect(previewSvg()?.querySelector("path")?.getAttribute("fill")).toBe(
      identityForeground("amber", "dark"),
    );
    expect(previewSvg()?.querySelector("rect")).toBeNull();
  } else {
    expect(previewSvg()?.getAttribute("data-icon")).toBe("Server");
  }
});

test("Auto uses the detected machine kind only while the system is unknown", async () => {
  reportMachineKind("laptop");
  const source = appearanceHost({ platform: null });
  await show(<HostAppearanceSection host={source} />);
  await expect.element(iconButton("Auto (Laptop)")).toBeVisible();
  expect(previewSvg()?.getAttribute("data-icon")).toBe("Laptop");
});

function LiveHost() {
  const [host, setHost] = useState(original);
  fixture.setIcon.mockImplementation(async (serverId: string, icon: HostIcon | null) => {
    if (serverId === host.serverId)
      setHost((current) => ({ ...current, appearance: withIcon(current.appearance, icon) }));
  });
  return <PreviewAndSidebar host={host} />;
}

test("an OS mark chosen in the Icon menu overrides the reported OS everywhere", async () => {
  await show(<LiveHost />);
  const windowsMark = previewSvg()?.outerHTML;
  await pick("Auto (Windows)", "macOS");
  await expect.element(iconButton("macOS")).toBeVisible();
  expect(fixture.setIcon).toHaveBeenCalledWith("host", "macos");
  expect(previewSvg()?.outerHTML).not.toBe(windowsMark);
  expect(previewSvg()?.outerHTML).toBe(sidebarSvg()?.outerHTML);
});

test("a failed save keeps the preview's OS icon and reports the error", async () => {
  fixture.setIcon.mockRejectedValue(new Error("disk full"));
  await show(<HostAppearanceSection host={original} />);
  const before = previewSvg()?.outerHTML;
  await pick("Auto (Windows)", "Laptop");
  await expect.poll(() => fixture.error.mock.calls.length).toBe(1);
  expect(fixture.error).toHaveBeenCalledWith(i18n.t("common.errors.unableToSave"));
  expect(previewSvg()?.outerHTML).toBe(before);
});

test("the preview shows the same friendly computer name as the sidebar", async () => {
  const host = appearanceHost({ label: "WORKSTN-7K2Q9D4", hostname: "WORKSTN-7K2Q9D4" });
  await show(<PreviewAndSidebar host={host} />);
  const preview = container.querySelector(
    '[data-testid="host-appearance-preview"] [data-testid="host-badge-host"]',
  );
  const sidebar = container.querySelector(
    '[data-testid="sidebar-example"] [data-testid="host-badge-host"]',
  );
  expect(preview?.textContent).toBe("WORKSTN 7K2Q9D4");
  expect(preview?.textContent).toBe(sidebar?.textContent);
});

test("icon-only and hidden states keep the preview aligned with the sidebar", async () => {
  const host = appearanceHost({
    appearance: { color: "teal", badgeDisplay: "icon", icon: "laptop" },
  });
  await show(<PreviewAndSidebar host={host} />);
  const badge = container.querySelector(
    '[data-testid="host-appearance-preview"] [data-testid="host-badge-host"]',
  );
  expect(badge?.textContent).toBe("");
  expect(badge?.getAttribute("aria-label")).toBe("Laptop");
  expect(previewSvg()?.getAttribute("data-icon")).toBe("Laptop");
  const hidden = appearanceHost({ appearance: { ...host.appearance, badgeDisplay: "hidden" } });
  await show(<PreviewAndSidebar host={hidden} />);
  expect(previewSvg()).toBeNull();
  expect(
    container.querySelector(
      '[data-testid="host-appearance-preview"] [data-testid="host-badge-host"]',
    ),
  ).toBeNull();
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [1440, 390, 320]) {
    test(`appearance controls and menu fit ${width}px in ${scheme}`, async () => {
      await page.viewport(width, 900);
      fixture.scheme = scheme;
      document.body.style.backgroundColor = (
        scheme === "dark" ? darkTheme : lightTheme
      ).colors.surface0;
      const host = appearanceHost({
        label: "Laptop with a deliberately long computer name for a narrow settings panel",
      });
      await show(<HostAppearanceSection host={host} />);
      await expect.element(iconButton("Auto (Windows)")).toBeVisible();
      const iconTitle = page.getByText("Icon", { exact: true }).first().element();
      const titleBounds = iconTitle.getBoundingClientRect();
      const trigger = iconButton("Auto (Windows)").element().getBoundingClientRect();
      expect(titleBounds.height).toBeLessThanOrEqual(
        Number.parseFloat(getComputedStyle(iconTitle).fontSize) * 1.5 + 1,
      );
      // Settings rows wrap by content: at 320px "Auto (Windows)" does not fit beside its label and
      // takes its own line, on the label's rail.
      if (width === 320) {
        expect(trigger.top).toBeGreaterThanOrEqual(titleBounds.bottom);
        expect(trigger.left).toBe(titleBounds.left);
      } else {
        expect(trigger.left).toBeGreaterThan(titleBounds.right);
        expect(trigger.top).toBeLessThan(titleBounds.bottom);
      }
      expect(trigger.right).toBeLessThanOrEqual(width);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth);
      const nameLabel = page.getByText("Name", { exact: true }).first().element();
      const lineHeight = Number.parseFloat(getComputedStyle(nameLabel).fontSize) * 1.5;
      expect(nameLabel.getBoundingClientRect().height).toBeLessThanOrEqual(lineHeight + 1);
      await page.screenshot({
        path: `../../../.vitest-screenshots/host-appearance-${scheme}-${width}.png`,
      });
      await iconButton("Auto (Windows)").click();
      await expect.element(menuItem("Laptop")).toBeVisible();
      // The popover draws off-screen until it has been measured.
      await expect
        .poll(() => menuItem("Laptop").element().getBoundingClientRect().left)
        .toBeGreaterThanOrEqual(0);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      for (const item of document.querySelectorAll('[role="menuitem"]')) {
        const bounds = item.getBoundingClientRect();
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(width);
      }
      await page.screenshot({
        path: `../../../.vitest-screenshots/host-appearance-menu-${scheme}-${width}.png`,
      });
    });
  }
}

/** The sidebar's own decision for one computer, drawn by the sidebar's badge. */
function PreviewAndOneComputerSidebar({ host }: { host: HostProfile }) {
  const badge = selectHostBadges({
    hosts: [host],
    localServerId: host.serverId,
    enabled: true,
    chosenOnly: true,
  }).get(host.serverId);
  return (
    <>
      <HostAppearanceSection host={host} />
      <div data-testid="sidebar-example">{badge ? <HostBadge badge={badge} /> : null}</div>
    </>
  );
}

test.each([1440, 390])(
  "a chosen badge shows for a single computer, and a hidden one says why at %ipx",
  async (width) => {
    await page.viewport(width, 900);
    const sidebarBadge = () => container.querySelector('[data-testid="host-badge-host"]');
    const note = page.getByTestId("host-appearance-preview-note");
    const chosen = (badgeDisplay: "name" | "icon" | "hidden" | null) =>
      show(
        <PreviewAndOneComputerSidebar
          host={appearanceHost({ appearance: { color: "teal", badgeDisplay } })}
        />,
      );
    await chosen("name");
    await expect.poll(sidebarBadge).not.toBeNull();
    expect(note.query()).toBeNull();
    await page.screenshot({ path: `../../../.vitest-screenshots/host-badge-name-${width}.png` });
    await chosen("icon");
    await expect.poll(sidebarBadge).not.toBeNull();
    await chosen("hidden");
    await expect.poll(sidebarBadge).toBeNull();
    await expect.element(note).toHaveTextContent("Hidden: no badge in the sidebar.");
    await page.screenshot({ path: `../../../.vitest-screenshots/host-badge-hidden-${width}.png` });
  },
);
