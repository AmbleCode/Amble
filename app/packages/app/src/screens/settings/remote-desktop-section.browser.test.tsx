import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { Alert } from "react-native";
import type { RemoteDesktopStreamApp } from "@getpaseo/protocol/messages";
import type { HostApp } from "@getpaseo/protocol/host-apps";

// The browser project has no registered Unistyles theme; give the real components the shipped light theme.
vi.mock("react-native-unistyles", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-native-unistyles")>();
  const { lightTheme } = await import("@/styles/theme");
  return {
    ...original,
    useUnistyles: () => ({ theme: lightTheme, rt: { breakpoint: "md", themeName: "light" } }),
  };
});

vi.mock("@/projects/icons", () => ({ useProjectIcons: () => new Map() }));

vi.mock("@/projects/host-projects", () => ({
  useHostProjects: () => [
    { projectName: "Game", hosts: [{ serverId: "host", projectId: "game" }] },
    { projectName: "Tools", hosts: [{ serverId: "host", projectId: "tools" }] },
  ],
  getHostProjectId: (
    project: { hosts: Array<{ serverId: string; projectId: string }> },
    serverId: string,
  ) => project.hosts.find((host) => host.serverId === serverId)?.projectId ?? null,
}));

const fixture = vi.hoisted(() => ({
  listStreamApps: vi.fn(async () => ({ sources: [] })),
  canBrowse: true,
  streamSupported: true,
  nativeSupported: false,
  streamApps: [] as RemoteDesktopStreamApp[],
}));
const patchConfig = vi.hoisted(() =>
  vi.fn(async (patch: { remoteDesktop: { streamApps: typeof fixture.streamApps } }) => {
    fixture.streamApps = patch.remoteDesktop.streamApps;
  }),
);
const confirm = vi.hoisted(() => vi.fn(async () => false));

vi.mock("@/runtime/host-features", () => ({
  useHostFeature: (_serverId: string, feature: string) => {
    if (feature === "hostApps") return fixture.canBrowse;
    if (feature === "streamWholeDesktop") return fixture.nativeSupported;
    return fixture.streamSupported;
  },
}));

vi.mock("@/runtime/host-runtime", async () => ({
  ...(await import("../../../test-stubs/host-runtime")),
  useHostRuntimeIsConnected: () => true,
  useHostRuntimeSnapshot: () => ({ activeConnection: { type: "directTcp" } }),
  useHostRuntimeClient: () => ({ listStreamApps: fixture.listStreamApps }),
}));

vi.mock("@/hooks/use-daemon-config", () => ({
  useDaemonConfig: () => ({
    config: { remoteDesktop: { streamApps: fixture.streamApps } },
    patchConfig,
  }),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return { ...actual, useTranslation: () => ({ t: (key: string) => key }) };
});

// Spy mode loads the module graph before applying the frame substitute.
vi.mock("@/components/adaptive-modal-sheet", { spy: true });
vi.mocked(AdaptiveModalSheet).mockImplementation(
  ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
);

vi.mock("@/components/settings/headings/settings-section", () => ({
  SettingsSection: ({
    children,
    trailing,
  }: {
    children?: React.ReactNode;
    trailing?: React.ReactNode;
  }) => (
    <section>
      {trailing}
      {children}
    </section>
  ),
}));

vi.mock("@/features/remote-desktop/host-apps", async () => {
  const React = await import("react");
  function MockHostAppPicker({ onSelect }: { onSelect: (app: HostApp) => void }) {
    const handleClick = React.useCallback(
      () =>
        onSelect({
          id: "app-chrome",
          name: "Google Chrome",
          target: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        }),
      [onSelect],
    );
    return React.createElement("button", {
      type: "button",
      "data-testid": "fake-host-app-picker",
      onClick: handleClick,
    });
  }
  return { HostAppPickerSheet: MockHostAppPicker };
});

vi.mock("@/components/ui/form-field", async () => {
  const React = await import("react");
  function MockField({
    label,
    trailing,
    children,
  }: {
    label: string;
    trailing?: React.ReactNode;
    children?: React.ReactNode;
  }) {
    return React.createElement(
      "div",
      null,
      React.createElement("span", null, label),
      trailing,
      children,
    );
  }
  interface MockInputProps {
    initialValue?: string;
    onChangeText?: (value: string) => void;
    testID?: string;
  }
  const MockFormTextInput = React.forwardRef<
    { replaceText: (text: string) => void; getText: () => string },
    MockInputProps
  >(function MockFormTextInput({ initialValue, onChangeText, testID }, ref) {
    const [value, setValue] = React.useState(initialValue ?? "");
    const handleChange = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => {
        setValue(event.target.value);
        onChangeText?.(event.target.value);
      },
      [onChangeText],
    );
    React.useImperativeHandle(
      ref,
      () => ({
        replaceText: (text: string) => {
          setValue(text);
          onChangeText?.(text);
        },
        getText: () => value,
      }),
      [onChangeText, value],
    );
    return React.createElement("input", {
      "data-testid": testID,
      value,
      onChange: handleChange,
    });
  });
  return { Field: MockField, FormTextInput: MockFormTextInput };
});

vi.mock("@/styles/settings", () => ({
  settingsStyles: {
    row: {},
    rowBorder: {},
    rowContent: {},
    rowTitle: {},
    rowHint: {},
    rowError: {},
    card: {},
  },
}));

vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: confirm }));

import { RemoteDesktopSection } from "./remote-desktop-section";

function inputValue(container: HTMLElement, testID: string): string | undefined {
  return container.querySelector<HTMLInputElement>(`[data-testid="${testID}"]`)?.value;
}

/** React tracks the last rendered value; the native setter keeps its onChange firing. */
function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("RemoteDesktopSection app browsing", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    fixture.canBrowse = true;
    fixture.streamSupported = true;
    fixture.nativeSupported = false;
    fixture.streamApps = [];
    confirm.mockReset();
    confirm.mockResolvedValue(false);
    patchConfig.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRegistriesRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function openAddSheet() {
    await act(async () => {
      root.render(<RemoteDesktopSection serverId="host" />);
    });
    const addButton = container.querySelector<HTMLButtonElement>(
      '[data-testid="remote-desktop-app-add-button"]',
    );
    expect(addButton?.getAttribute("aria-label")).toBe("settings.host.remoteDesktop.apps.addTitle");
    await act(async () => addButton?.click());
  }

  it("fills Target and Label from the browsed app", async () => {
    await openAddSheet();

    const browse = container.querySelector<HTMLButtonElement>(
      '[data-testid="remote-desktop-app-browse"]',
    );
    expect(browse).not.toBeNull();
    await act(async () => browse?.click());

    const picker = container.querySelector<HTMLButtonElement>(
      '[data-testid="fake-host-app-picker"]',
    );
    expect(picker).not.toBeNull();
    await act(async () => picker?.click());

    expect(inputValue(container, "remote-desktop-app-target-input")).toBe(
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    );
    expect(inputValue(container, "remote-desktop-app-label-input")).toBe("Google Chrome");

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="remote-desktop-app-save"]')
        ?.click(),
    );
    expect(patchConfig).toHaveBeenCalledWith({
      remoteDesktop: {
        streamApps: [
          expect.objectContaining({
            kind: "unity-project",
            targetRef: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            displayLabel: "Google Chrome",
          }),
        ],
      },
    });
  });

  it("keeps a typed label when an app is picked", async () => {
    await openAddSheet();

    const label = container.querySelector<HTMLInputElement>(
      '[data-testid="remote-desktop-app-label-input"]',
    );
    await act(async () => {
      if (!label) return;
      typeInto(label, "My stream");
    });

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="remote-desktop-app-browse"]')
        ?.click(),
    );
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[data-testid="fake-host-app-picker"]')?.click(),
    );

    expect(inputValue(container, "remote-desktop-app-label-input")).toBe("My stream");
    expect(inputValue(container, "remote-desktop-app-target-input")).toContain("chrome.exe");
  });

  it("saves a document launch profile and keeps installed-app browsing reachable", async () => {
    await openAddSheet();
    await page
      .getByRole("button", {
        name: "Open project in this application (Open application)",
        exact: true,
      })
      .click();
    await page.getByText("Photoshop document", { exact: true }).click();
    await expect.element(page.getByTestId("remote-desktop-app-browse")).toBeVisible();
    await page.getByTestId("remote-desktop-app-browse").click();
    await page.getByTestId("fake-host-app-picker").click();
    await page.getByTestId("remote-desktop-app-save").click();
    expect(fixture.streamApps[0]).toMatchObject({
      kind: "file",
      projectTool: "photoshop",
      targetRef: expect.stringContaining("chrome.exe"),
      projectLaunch: { target: "file", arguments: ["{file}"], extensions: [".psd", ".psb"] },
    });
    await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
    await page.getByTestId(`remote-desktop-app-edit-${fixture.streamApps[0]!.id}`).click();
    await page.getByTestId("remote-desktop-app-save").click();
    expect(fixture.streamApps[0]?.projectLaunch?.arguments).toEqual(["{file}"]);
  });

  it("hides the browse action when the host cannot enumerate apps", async () => {
    fixture.canBrowse = false;
    await openAddSheet();
    expect(container.querySelector('[data-testid="remote-desktop-app-browse"]')).toBeNull();
    expect(
      container.querySelector('[data-testid="remote-desktop-app-target-input"]'),
    ).not.toBeNull();
  });

  it("keeps add, edit, and confirmed delete actions reachable in the apps card", async () => {
    fixture.streamApps = [
      {
        id: "github",
        kind: "unity-project",
        targetRef: "github-desktop",
        displayLabel: "GitHub Desktop",
      },
    ];
    await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
    expect(
      container.querySelector('[data-testid="remote-desktop-apps-card"]')?.textContent,
    ).toContain("GitHub Desktop");
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="remote-desktop-app-add-button"]')
        ?.click(),
    );
    expect(container.querySelector('[data-testid="remote-desktop-app-sheet"]')).not.toBeNull();
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="remote-desktop-app-save"]')
        ?.click(),
    );
    expect(container.textContent).toContain("settings.host.remoteDesktop.apps.targetLabel");
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="remote-desktop-app-edit-github"]')
        ?.click(),
    );
    expect(inputValue(container, "remote-desktop-app-target-input")).toBe("github-desktop");
    confirm.mockResolvedValueOnce(true);
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="remote-desktop-app-remove-github"]')
        ?.click(),
    );
    expect(confirm).toHaveBeenCalledOnce();
    expect(patchConfig).toHaveBeenCalledWith({ remoteDesktop: { streamApps: [] } });
  });

  it("removes one entry from a long saved list with a single reduced patch", async () => {
    fixture.streamApps = Array.from({ length: 250 }, (_, index) => ({
      id: `legacy-${index}`,
      kind: "command" as const,
      targetRef: `tool-${index}`,
      displayLabel: index === 7 ? "Unity" : `Tool ${index}`,
    }));
    confirm.mockResolvedValueOnce(true);
    await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[data-testid="remote-desktop-app-remove-legacy-7"]')
        ?.click(),
    );
    expect(patchConfig).toHaveBeenCalledOnce();
    const sent = patchConfig.mock.calls[0]![0].remoteDesktop.streamApps;
    expect(sent).toHaveLength(249);
    expect(sent.some((app) => app.id === "legacy-7")).toBe(false);
  });

  it("explains a reset connection and keeps the support code when saving fails", async () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => undefined);
    try {
      fixture.streamApps = [{ id: "unity", kind: "command", targetRef: "unity" }];
      confirm.mockResolvedValueOnce(true);
      patchConfig.mockRejectedValueOnce(new Error("OWNER_BUFFER_LIMIT"));
      await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>('[data-testid="remote-desktop-app-remove-unity"]')
          ?.click(),
      );
      await vi.waitFor(() => expect(alert).toHaveBeenCalledOnce());
      expect(alert).toHaveBeenCalledWith(
        "settings.host.remoteDesktop.errors.saveTitle",
        "settings.host.remoteDesktop.errors.connectionBusy",
      );
      expect(fixture.streamApps).toHaveLength(1);
    } finally {
      alert.mockRestore();
    }
  });

  it("omits the saved-app section without a misleading error on a native-only host", async () => {
    fixture.streamSupported = false;
    fixture.nativeSupported = true;
    await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
    expect(container.querySelector('[data-testid="remote-desktop-unavailable"]')).toBeNull();
    expect(container.querySelector('[data-testid="remote-desktop-apps-section"]')).toBeNull();
    expect(container.textContent).toBe("");
  });

  it("edits saved assignments, preserves unknown metadata and can restore All projects", async () => {
    fixture.streamApps = [
      {
        id: "unity",
        kind: "command",
        targetRef: "unity",
        projectIds: ["game", "missing"],
        futureField: "retain",
      },
    ];
    await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
    await page.getByTestId("remote-desktop-app-edit-unity").click();
    await expect
      .element(page.getByTestId("stream-app-project-game"))
      .toHaveAttribute("aria-checked", "true");
    await expect
      .element(page.getByTestId("stream-app-project-missing"))
      .toHaveAttribute("aria-checked", "true");
    await page.getByTestId("stream-app-project-missing").click();
    await page.getByTestId("stream-app-project-tools").click();
    await page.getByTestId("remote-desktop-app-save").click();
    expect(patchConfig).toHaveBeenLastCalledWith({
      remoteDesktop: {
        streamApps: [
          expect.objectContaining({
            id: "unity",
            projectIds: ["game", "tools"],
            futureField: "retain",
          }),
        ],
      },
    });
    await act(async () => root.render(<RemoteDesktopSection serverId="host" />));
    await page.getByTestId("remote-desktop-app-edit-unity").click();
    await page
      .getByRole("button", { name: "settings.host.remoteDesktop.apps.allProjects", exact: true })
      .click();
    await page.getByTestId("remote-desktop-app-save").click();
    expect(fixture.streamApps[0]).not.toHaveProperty("projectIds");
    expect(fixture.streamApps[0]?.futureField).toBe("retain");
  });

  it("keeps assignment and target drafts open after a failed save", async () => {
    await openAddSheet();
    await page.getByTestId("remote-desktop-app-target-input").fill("unity");
    await page
      .getByRole("button", {
        name: "settings.host.remoteDesktop.apps.selectedProjects",
        exact: true,
      })
      .click();
    await page.getByTestId("stream-app-project-game").click();
    patchConfig.mockRejectedValueOnce(new Error("Save failed"));
    await page.getByTestId("remote-desktop-app-save").click();
    await expect.element(page.getByTestId("remote-desktop-app-sheet")).toBeVisible();
    await expect.element(page.getByTestId("remote-desktop-app-target-input")).toHaveValue("unity");
    await expect
      .element(page.getByTestId("stream-app-project-game"))
      .toHaveAttribute("aria-checked", "true");
    await page.getByTestId("remote-desktop-app-save").click();
    expect(fixture.streamApps[0]?.projectIds).toEqual(["game"]);
  });

  it("prevents duplicate saves and ignores completion after changing computers", async () => {
    let finish!: () => void;
    patchConfig.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await openAddSheet();
    await page.getByTestId("remote-desktop-app-target-input").fill("unity");
    await page.getByTestId("remote-desktop-app-save").click();
    await expect.element(page.getByTestId("remote-desktop-app-save")).toBeDisabled();
    expect(patchConfig).toHaveBeenCalledOnce();
    await act(async () => root.render(<RemoteDesktopSection serverId="another-host" />));
    await page.getByTestId("remote-desktop-app-add-button").click();
    await page.getByTestId("remote-desktop-app-target-input").fill("another-app");
    await act(async () => finish());
    await expect
      .element(page.getByTestId("remote-desktop-app-target-input"))
      .toHaveValue("another-app");
    expect(patchConfig).toHaveBeenCalledOnce();
  });
});
