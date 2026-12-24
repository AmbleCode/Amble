/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { HostAppearanceSection } from "./host-appearance-section";
import type { HostProfile } from "@/types/host-connection";
import type { HostBadgeModel } from "@/hosts/appearance";

const fixture = vi.hoisted(() => ({
  connected: true,
  config: null as { displayName?: string } | null,
  renameHost: vi.fn(),
  patch: vi.fn(),
  toastShow: vi.fn(),
  submitError: null as string | null,
  previewBadge: null as HostBadgeModel | null,
  modal: {
    initialValue: "",
    allowUnchangedSubmit: false,
    submit: async (_value: string) => {},
  },
}));

vi.mock("react-native-unistyles", async () => {
  const { darkTheme: theme } = await import("@/styles/theme");
  return {
    StyleSheet: {
      create: (factory: unknown) => (typeof factory === "function" ? factory(theme) : factory),
    },
    withUnistyles: (component: unknown) => component,
  };
});
vi.mock("@/styles/settings", () => ({ settingsStyles: {} }));
vi.mock("@/hosts/host-icon-glyph", () => ({ HostIconGlyph: () => null }));
vi.mock("@/components/sidebar/display-preferences/model", () => ({
  useSidebarMetaPreferences: () => ({ rowItems: { host: true } }),
}));
vi.mock("@/styles/identity-colors", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/styles/identity-colors")>()),
  identityColor: () => "#000000",
  IDENTITY_COLOR_NAMES: ["blue"],
}));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DropdownMenuTrigger: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DropdownMenuContent: () => null,
  DropdownMenuItem: () => null,
  DropdownMenuSeparator: () => null,
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerIdState: () => ({ status: "resolved", serverId: null }),
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: { sessions: Record<string, never> }) => unknown) =>
    selector({ sessions: {} }),
}));
vi.mock("@/hooks/use-file-picker", () => ({ useFilePicker: () => ({ pickFiles: vi.fn() }) }));
// The feature's index also loads its connection screens, and with them most of the app.
vi.mock(
  "@/features/host-presence/hosts",
  () => import("@/features/host-presence/hosts/use-host-rename"),
);
vi.mock("@/components/sidebar/workspace-meta-row", () => ({
  WorkspaceMetaRow: ({ hostBadge }: { hostBadge: HostBadgeModel | null }) => {
    fixture.previewBadge = hostBadge;
    return null;
  },
}));
vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = {
    useToast: () => ({ show: fixture.toastShow, error: vi.fn(), copied: vi.fn() }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/runtime/host-runtime", () => ({
  useHostMutations: () => ({
    renameHost: fixture.renameHost,
    setHostColor: vi.fn(),
    setHostIcon: vi.fn(),
    setHostBadgeDisplay: vi.fn(),
  }),
  useHostRuntimeIsConnected: () => fixture.connected,
  useHosts: () => [],
}));
vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({ config: fixture.config, patchConfig: fixture.patch }),
}));
vi.mock("@/components/rename-modal", () => ({
  AdaptiveRenameModal: ({
    visible,
    initialValue,
    allowUnchangedSubmit,
    onSubmit,
    testID,
  }: {
    visible: boolean;
    initialValue: string;
    allowUnchangedSubmit?: boolean;
    onSubmit: (value: string) => Promise<void> | void;
    testID?: string;
  }) => {
    fixture.modal.initialValue = initialValue;
    fixture.modal.allowUnchangedSubmit = Boolean(allowUnchangedSubmit);
    fixture.modal.submit = async (value: string) => {
      try {
        await onSubmit(value);
        fixture.submitError = null;
      } catch (error) {
        fixture.submitError = error instanceof Error ? error.message : String(error);
      }
    };
    if (!visible) return null;
    return React.createElement("div", { "data-testid": testID });
  },
}));

const host = {
  serverId: "host",
  label: "Studio Mac",
  hostname: "studio-mac.local",
  platform: "macos",
  appearance: { color: "none", badgeDisplay: null },
  lifecycle: {},
  connections: [],
  preferredConnectionId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
} as unknown as HostProfile;

beforeEach(() => {
  fixture.connected = true;
  fixture.config = { displayName: "Studio Mac" };
  fixture.submitError = null;
  fixture.previewBadge = null;
  fixture.renameHost.mockReset().mockResolvedValue(undefined);
  fixture.patch.mockReset().mockImplementation(async (patch: unknown) => patch);
  fixture.toastShow.mockReset();
});

afterEach(cleanup);

function appearanceHost(patch: Partial<HostProfile>): HostProfile {
  return { ...host, ...patch };
}

test.each(["windows", "macos", "linux"] as const)(
  "the preview draws the %s OS as the real badge icon",
  (platform) => {
    const source = appearanceHost({ platform });
    render(<HostAppearanceSection host={source} />);
    // With no chosen or detected icon, the reported OS draws as the badge icon.
    expect(fixture.previewBadge).toMatchObject({
      icon: platform,
      label: "Studio Mac",
      showLabel: true,
    });
  },
);

test("previewing icon-only and hidden preserves the selected icon and visibility", () => {
  const edited = appearanceHost({
    appearance: { color: "amber", badgeDisplay: "icon", icon: "laptop" },
  });
  const view = render(<HostAppearanceSection host={edited} />);
  expect(fixture.previewBadge).toMatchObject({
    icon: "laptop",
    color: "amber",
    showLabel: false,
  });
  const hidden = appearanceHost({ appearance: { ...edited.appearance, badgeDisplay: "hidden" } });
  view.rerender(<HostAppearanceSection host={hidden} />);
  expect(fixture.previewBadge).toBeNull();
});

test("publishes a changed name to the host before saving the local label", async () => {
  render(<HostAppearanceSection host={host} />);

  await fixture.modal.submit("New name");

  expect(fixture.patch).toHaveBeenCalledWith({ displayName: "New name" });
  expect(fixture.renameHost).toHaveBeenCalledWith("host", "New name");
  expect(fixture.patch.mock.invocationCallOrder[0]).toBeLessThan(
    fixture.renameHost.mock.invocationCallOrder[0]!,
  );
});

test("an offline host renames locally and explains the network name was not changed", async () => {
  fixture.connected = false;
  fixture.config = null;
  render(<HostAppearanceSection host={host} />);

  expect(fixture.modal.allowUnchangedSubmit).toBe(false);
  await fixture.modal.submit("New name");

  expect(fixture.patch).not.toHaveBeenCalled();
  expect(fixture.renameHost).toHaveBeenCalledWith("host", "New name");
  expect(fixture.toastShow).toHaveBeenCalledWith("settings.host.daemon.rename.offlineNote", {
    variant: "info",
  });
});

test("an unchanged label still publishes when the host's network name differs", async () => {
  fixture.config = { displayName: "Old network name" };
  render(<HostAppearanceSection host={host} />);

  expect(fixture.modal.allowUnchangedSubmit).toBe(true);
  await fixture.modal.submit("Studio Mac");

  expect(fixture.patch).toHaveBeenCalledWith({ displayName: "Studio Mac" });
  expect(fixture.renameHost).toHaveBeenCalledWith("host", "Studio Mac");
});

test("a loaded host with no saved network name can publish the current label unchanged", async () => {
  // `{}` is a loaded config with no explicit displayName: the host still uses
  // its default OS name, so the unchanged label is meaningful to publish.
  fixture.config = {};
  render(<HostAppearanceSection host={host} />);

  expect(fixture.modal.allowUnchangedSubmit).toBe(true);
  await fixture.modal.submit("Studio Mac");

  expect(fixture.patch).toHaveBeenCalledWith({ displayName: "Studio Mac" });
  expect(fixture.renameHost).toHaveBeenCalledWith("host", "Studio Mac");
  expect(fixture.submitError).toBeNull();
});

test("a host that drops the setting still reports unsupported with no saved network name", async () => {
  fixture.config = {};
  fixture.patch.mockResolvedValue({});
  render(<HostAppearanceSection host={host} />);

  expect(fixture.modal.allowUnchangedSubmit).toBe(true);
  await fixture.modal.submit("Studio Mac");

  expect(fixture.renameHost).not.toHaveBeenCalled();
  expect(fixture.submitError).toBe("settings.host.daemon.rename.unsupported");
});

test("matching local and network names keep the modal's unchanged guard", async () => {
  render(<HostAppearanceSection host={host} />);

  expect(fixture.modal.initialValue).toBe("Studio Mac");
  expect(fixture.modal.allowUnchangedSubmit).toBe(false);

  // Even if submitted programmatically, a matching pair stays a no-op.
  await fixture.modal.submit("Studio Mac");
  expect(fixture.patch).not.toHaveBeenCalled();
  expect(fixture.renameHost).not.toHaveBeenCalled();
});

test("a host that drops the setting reports it and leaves the local label alone", async () => {
  fixture.patch.mockResolvedValue({});
  render(<HostAppearanceSection host={host} />);

  await fixture.modal.submit("New name");

  expect(fixture.renameHost).not.toHaveBeenCalled();
  expect(fixture.submitError).toBe("settings.host.daemon.rename.unsupported");
});
