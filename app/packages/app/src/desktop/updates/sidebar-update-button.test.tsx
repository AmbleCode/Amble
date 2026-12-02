/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updater = vi.hoisted(() => ({
  checkForUpdates: vi.fn().mockResolvedValue(null),
  state: {
    isDesktopApp: true,
    status: "available" as "available" | "installing" | "pending" | "error",
    statusText: "Update ready: v0.1.3",
    availableUpdate: { latestVersion: "0.1.3" } as { latestVersion: string } | null,
    downloadProgress: null as { percent: number } | null,
    errorMessage: null as string | null,
    isInstalling: false,
    checkForUpdates: vi.fn().mockResolvedValue(null),
    installUpdate: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock("react-native", () => ({
  Text: ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) => (
    <span {...props}>{children}</span>
  ),
  View: ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) => (
    <div {...props}>{children}</div>
  ),
}));
vi.mock("react-native-unistyles", () => ({
  withUnistyles: (component: unknown) => component,
  StyleSheet: {
    create: (factory: unknown) =>
      typeof factory === "function"
        ? factory({
            spacing: { 1: 4, 2: 8, 3: 12, 4: 16 },
            iconSize: { sm: 14 },
            colors: {},
            fontSize: {},
            fontWeight: {},
            borderRadius: {},
          })
        : factory,
  },
}));
vi.mock("lucide-react-native", () => ({ Download: () => <span /> }));
vi.mock("@/features/navigation/branding", () => ({
  AmbleLogo: () => <span aria-label="Amble" />,
  LYRE_RELEASES_URL: "https://example.test/releases",
}));
vi.mock("@/constants/platform", () => ({ getIsElectron: () => true }));
vi.mock("@/changelog", () => ({ openChangelog: vi.fn() }));
vi.mock("@/components/ui/control-geometry", () => ({ buttonIconSize: { xs: 12, sm: 14 } }));
vi.mock("@/desktop/updates/update-progress-wheel", () => ({
  UpdateProgressWheel: ({ percent }: { percent: number }) => (
    <span data-testid="sidebar-update-progress-wheel">{percent}</span>
  ),
}));
vi.mock("@/desktop/updates/use-desktop-app-updater", () => ({
  useDesktopAppUpdater: () => updater.state,
}));
vi.mock("@/desktop/updates/sidebar-update-button-state", async () => {
  const actual = await vi.importActual<typeof import("./sidebar-update-button-state")>(
    "./sidebar-update-button-state",
  );
  return actual;
});
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    testID,
    leftIcon,
    loading,
    disabled,
  }: React.PropsWithChildren<Record<string, unknown>>) => (
    <button
      type="button"
      data-testid={testID as string}
      onClick={onPress as () => void}
      disabled={disabled === true || loading === true}
    >
      {React.isValidElement(leftIcon) ? leftIcon : null}
      {children}
    </button>
  ),
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    children,
    testID,
  }: React.PropsWithChildren<{ visible: boolean; testID?: string }>) =>
    visible ? <div data-testid={testID}>{children}</div> : null,
}));
vi.mock("@/styles/settings", () => ({ settingsStyles: { rowHint: {} } }));
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  TooltipTrigger: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  TooltipContent: ({ children }: React.PropsWithChildren) => (
    <div data-testid="update-tooltip">{children}</div>
  ),
}));

vi.stubGlobal("React", React);
vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

import { SidebarUpdateButton } from "./sidebar-update-button";

describe("SidebarUpdateButton", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    container.style.width = "320px";
    document.body.appendChild(container);
    root = createRoot(container);
    updater.state.installUpdate.mockClear();
    updater.state.status = "available";
    updater.state.isInstalling = false;
    updater.state.downloadProgress = null;
    updater.state.errorMessage = null;
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("labels the update control and opens its sheet without installing", async () => {
    await act(async () => {
      root.render(<SidebarUpdateButton />);
    });

    expect(container.querySelector('[data-testid="sidebar-update-button"]')?.textContent).toBe(
      "Update",
    );
    expect(container.textContent).toContain("Update to v0.1.3");
    expect(container.querySelector('[data-testid="update-tooltip"]')?.textContent).toContain(
      "Update to v0.1.3",
    );
    expect(container.querySelector('[data-testid="sidebar-update-sheet"]')).toBeNull();

    await act(async () => {
      (
        container.querySelector('[data-testid="sidebar-update-button"]') as HTMLButtonElement
      ).click();
    });

    expect(container.querySelector('[data-testid="sidebar-update-sheet"]')).not.toBeNull();
    expect(updater.state.installUpdate).not.toHaveBeenCalled();
  });

  it("keeps the compact Update action for pending and failed updates", async () => {
    updater.state.status = "pending";
    await act(async () => root.render(<SidebarUpdateButton />));
    expect(container.querySelector('[data-testid="sidebar-update-button"]')?.textContent).toBe(
      "Update",
    );
    updater.state.status = "error";
    await act(async () => root.render(<SidebarUpdateButton />));
    expect(container.querySelector('[data-testid="sidebar-update-button"]')?.textContent).toBe(
      "Update",
    );
  });

  it("fills the sidebar wheel and shows the percent while the update downloads", async () => {
    updater.state.status = "installing";
    updater.state.isInstalling = true;
    updater.state.downloadProgress = { percent: 42 };

    await act(async () => {
      root.render(<SidebarUpdateButton />);
    });

    expect(
      container.querySelector('[data-testid="sidebar-update-progress-wheel"]')?.textContent,
    ).toBe("42");
    expect(container.textContent).toContain("Downloading update... 42%");

    await act(async () => {
      (
        container.querySelector('[data-testid="sidebar-update-button"]') as HTMLButtonElement
      ).click();
    });

    expect(container.querySelector('[data-testid="sidebar-update-sheet"]')).not.toBeNull();
  });
});
