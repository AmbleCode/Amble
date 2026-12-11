import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { requestAddDevice } from "./add-device-request";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { page } from "vitest/browser";
import { expect, test, vi } from "vitest";
import { PairDeviceAccessSection } from "./section";
import { useSessionStore } from "@/stores/session-store";
import { darkTheme, lightTheme } from "@/styles/theme";
// Native file sharing is outside this device-access browser fixture.
vi.mock("expo-sharing", () => ({
  isAvailableAsync: vi.fn(async () => false),
  shareAsync: vi.fn(),
}));
vi.mock("lucide-react-native", async () => await import("lucide-react"));
const iconUri =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="#2b6ca3"/><text x="7" y="17" font-size="14" fill="white">S</text></svg>',
  );
vi.mock("@/projects/icons", () => ({
  useProjectIcons: ({ projects }: { projects: { projectViewKey: string }[] }) =>
    new Map(projects.map((project) => [project.projectViewKey, iconUri])),
}));

const fixture = vi.hoisted(() => {
  const hostState = vi.fn();
  return {
    hostState,
    updateOwner: vi.fn(),
    owner: { hostState, revoke: vi.fn(), setWake: vi.fn() },
    preview: {
      hostState,
      updateSavedPairings: vi.fn(),
      revoke: vi.fn(),
      streamSources: vi.fn(async () => [{ id: "stream", displayLabel: "Project preview" }]),
      teamList: vi.fn(async () => ({ teams: [] })),
    },
    manageHost: vi.fn(),
    remoteManageEnabled: false,
    mode: "dark",
  };
});
vi.mock("@getpaseo/highlight", () => ({
  darkHighlightColors: {},
  lightHighlightColors: {},
  isSyntaxThemeId: () => true,
  highlightCode: () => [],
}));
vi.mock("react-native-unistyles", async () => {
  const { StyleSheet: NativeStyleSheet } = await import("react-native");
  const { darkTheme: nativeDarkTheme, lightTheme: nativeLightTheme } =
    await import("@/styles/theme");
  const current = () => (fixture.mode === "dark" ? nativeDarkTheme : nativeLightTheme);
  type Styles = Record<string, unknown>;
  return {
    useUnistyles: () => ({
      theme: current(),
      rt: { breakpoint: window.innerWidth < 500 ? "xs" : "md" },
    }),
    UnistylesRuntime: { themeName: "dark", setTheme: () => undefined },
    StyleSheet: {
      ...NativeStyleSheet,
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

test("an owner connection opens management for the selected remote PC", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.remoteManageEnabled = true;
  fixture.manageHost.mockResolvedValue({
    type: "lyre.owner.managed",
    action: "list",
    serverId: "remote-host",
    principals: [{ id: "remote-device", label: "Owner laptop" }],
    users: [],
  });
  await page.viewport(390, 800);
  const container = document.createElement("div");
  container.style.width = "358px";
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<PairDeviceAccessSection serverId="remote-host" />));
    await expect
      .element(page.getByRole("checkbox", { name: "Owner laptop · remote-d" }))
      .toBeVisible();
    expect(page.getByRole("button", { name: "Add a device" }).elements()).toHaveLength(0);
    expect(page.getByRole("button", { name: "Create pairing link" }).elements()).toHaveLength(0);
    await act(async () => requestAddDevice());
    await expect.element(page.getByRole("button", { name: "Create pairing link" })).toBeVisible();
    expect(fixture.manageHost).toHaveBeenCalledWith({
      serverId: "remote-host",
      action: "list",
      includePairingFacts: true,
    });
    expect(fixture.hostState).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    fixture.remoteManageEnabled = false;
  }
});
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => "local-host",
  useIsLocalDaemon: (serverId: string) => serverId === "local-host",
}));
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: () => ({
    remoteOwner: fixture.remoteManageEnabled
      ? { ...fixture.owner, manageHost: fixture.manageHost }
      : fixture.owner,
  }),
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => fixture.preview,
  clientPreviewInvitationLink: vi.fn(),
}));
// Spy mode loads the module graph before applying the frame substitute.
vi.mock("@/components/adaptive-modal-sheet", { spy: true });
vi.mocked(AdaptiveModalSheet).mockImplementation(
  ({
    visible,
    children,
    footer,
  }: React.PropsWithChildren<{ visible: boolean; footer?: React.ReactNode }>) =>
    visible ? (
      <div>
        {children}
        {footer}
      </div>
    ) : null,
);
vi.mock("./connection-settings", () => ({ ConnectionSettingsPanel: () => null }));
vi.mock("@/features/remote-routes/remote-access/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/remote-routes/remote-access/client")>()),
  updateOwnerSavedPairings: fixture.updateOwner,
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: vi.fn() }));
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ uri: "" }) } }));
vi.mock("expo-crypto", () => ({
  randomUUID: () => "00000000-0000-4000-8000-000000000000",
  getRandomBytes: () => new Uint8Array(16),
  getRandomValues: (array: Uint8Array<ArrayBuffer>) => crypto.getRandomValues(array),
  digestStringAsync: async () => "",
  digest: async () => new Uint8Array(0),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  CryptoEncoding: { HEX: "hex" },
}));
vi.mock("expo-router", () => {
  const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), canGoBack: () => false };
  return {
    router,
    useRouter: () => router,
    usePathname: () => "/",
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
  };
});

test.each([390, 1100])("remote host management stays unavailable at %ipx", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  await page.viewport(width, 800);
  const container = document.createElement("div");
  container.style.width = `${width - 32}px`;
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<PairDeviceAccessSection serverId="remote-host" />));
    expect(container.textContent).toContain("Open Pair Device on the selected host computer");
    expect(container.textContent).toContain("PAIR_DEVICE_HOST_REQUIRED");
    expect(container.textContent).not.toContain("Add a device");
    await expect
      .element(page.getByRole("button", { name: "Refresh devices and apps" }))
      .toBeVisible();
    expect(container.textContent).not.toContain("Update saved pairings");
    await page.getByRole("button", { name: "Refresh devices and apps" }).click();
    await expect.element(page.getByText("Devices and apps refreshed.")).toBeVisible();
    expect(fixture.updateOwner).toHaveBeenCalledOnce();
    expect(fixture.preview.updateSavedPairings).toHaveBeenCalledOnce();
    expect(container.querySelector('[role="switch"]')).toBeNull();
    expect(fixture.hostState).not.toHaveBeenCalled();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([320, 390, 1100])(
  "local sharing overview and invitation steps fit at %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    fixture.hostState.mockResolvedValue({
      principals: [{ id: "owner", label: "My Mac" }],
      permissions: [],
      targets: [{ workspaceId: "stock", scriptName: "dev", title: "Stockroom" }],
      devices: [{ id: "user", label: "Alex phone", workspaceId: "stock", scriptName: "dev" }],
    });
    await page.viewport(width, 1000);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width - 32}px`,
      margin: "16px auto",
      fontFamily: "sans-serif",
      background: darkTheme.colors.surface0,
    });
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => root.render(<PairDeviceAccessSection serverId="local-host" />));
      await expect.element(page.getByRole("heading", { name: "Viewers" })).toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      expect(container.textContent).not.toContain("Update saved pairings");
      await expect
        .element(page.getByRole("button", { name: "Refresh devices", exact: true }))
        .toBeVisible();
      await page.getByRole("button", { name: "Refresh devices", exact: true }).click();
      await expect
        .element(page.getByText("Devices, apps and saved pairings refreshed."))
        .toBeVisible();
      expect(fixture.updateOwner).toHaveBeenCalledOnce();
      expect(fixture.preview.updateSavedPairings).toHaveBeenCalledOnce();
      await page.screenshot({
        path: `../../../../.vitest-screenshots/sharing-overview-${width}.png`,
        element: container,
      });
      expect(
        page.getByRole("button", { name: "Add a device", exact: true }).elements(),
      ).toHaveLength(0);
      expect(
        page.getByRole("button", { name: "Invite a user", exact: true }).elements(),
      ).toHaveLength(0);
      await act(async () => requestAddDevice());
      await expect
        .element(page.getByRole("button", { name: "Full Access", exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Viewer — shared apps only", exact: true }))
        .toBeVisible();
      const accessOrder = ["Full Access", "Viewer — shared apps only"]
        .map(
          (name) =>
            page.getByRole("button", { name, exact: true }).element().getBoundingClientRect().top,
        )
        .filter((top) => top > 0);
      expect(accessOrder).toHaveLength(2);
      expect([...accessOrder].sort((a, b) => a - b)).toEqual(accessOrder);
      await page.screenshot({
        path: `../../../../.vitest-screenshots/add-device-${width}.png`,
        element: container,
      });
      await page.getByRole("button", { name: "Viewer — shared apps only", exact: true }).click();
      await expect
        .element(page.getByRole("checkbox", { name: "Stockroom", exact: true }))
        .toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      expect(container.textContent).toContain("3 · Choose apps to share");
      await expect.element(page.getByRole("button", { name: "Create invitations" })).toBeDisabled();
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);

test.each([320, 1100])("bulk access selection and review fit at %ipx", async (width) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.hostState.mockResolvedValue({
    principals: [
      { id: "owner", label: "SM-A505G" },
      { id: "browser", label: "Web browser" },
    ],
    permissions: [],
    targets: [],
    devices: [],
  });
  await page.viewport(width, 1000);
  const container = document.createElement("div");
  Object.assign(container.style, { width: `${width - 32}px`, margin: "16px auto" });
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<PairDeviceAccessSection serverId="local-host" />));
    await page.getByRole("button", { name: "Select all" }).click();
    await expect.element(page.getByText("2 selected")).toBeVisible();
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    await page.screenshot({
      path: `../../../../.vitest-screenshots/bulk-access-${width}.png`,
      element: container,
    });
    await page.getByRole("button", { name: "Revoke selected" }).click();
    await expect.element(page.getByRole("button", { name: "Revoke 2 grants" })).toBeVisible();
    expect(fixture.owner.revoke).not.toHaveBeenCalled();
    await page.getByRole("button", { name: "Revoke 2 grants" }).click();
    await expect.element(page.getByText(/Requests finished. 2 of 2 grants revoked/)).toBeVisible();
    expect(fixture.owner.revoke.mock.calls).toEqual([
      [{ principalId: "owner" }],
      [{ principalId: "browser" }],
    ]);
    expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([390, 1100])(
  "device details and controls align in both themes at %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    fixture.remoteManageEnabled = false;
    const names = [
      "MacBook Air",
      "Owner's laptop",
      "Samsung diagnostic phone",
      "iPhone",
      "Web browser",
      "A computer with a very long host and platform name (macOS)",
    ];
    fixture.hostState.mockResolvedValue({
      principals: names.map((label, index) => ({
        id: `owner-${index}`,
        label,
        pairedBy: "Owner account",
        pairedAt: Date.UTC(2026, 8, 28, 9, 30),
        lastSeenAt: Date.UTC(2026, 8, 30, 9, 30),
        wakeOnLan: index % 2 === 0,
      })),
      permissions: [],
      devices: [],
      targets: [],
    });
    // Keep every representative row within the captured viewport.
    await page.viewport(width, 2000);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width - 32}px`,
      maxWidth: "756px",
      margin: "16px auto",
    });
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const mode of ["dark", "light"]) {
        fixture.mode = mode;
        document.body.style.backgroundColor = mode === "dark" ? "#121214" : "#fafafa";
        await act(async () =>
          root.render(<PairDeviceAccessSection key={mode} serverId="local-host" />),
        );
        await expect
          .element(page.getByRole("heading", { name: "Full Access devices" }))
          .toBeVisible();
        expect(container.textContent).toContain("6 access grants");
        const actions = names.map((_, index) =>
          page.getByTestId(`access-actions-owner:owner-${index}`).element().getBoundingClientRect(),
        );
        for (let index = 0; index < names.length; index++) {
          const row = page
            .getByTestId(`access-row-owner:owner-${index}`)
            .element()
            .getBoundingClientRect();
          const action = actions[index];
          expect(action.right).toBeCloseTo(row.right, 0);
          expect(action.right).toBeCloseTo(actions[0].right, 0);
          if (width >= 500) {
            const identity = page
              .getByRole("checkbox", { name: `${names[index]} · owner-${index}` })
              .element()
              .getBoundingClientRect();
            expect(action.top + action.height / 2).toBeCloseTo(
              identity.top + identity.height / 2,
              0,
            );
          }
          const revoke = page
            .getByRole("button", { name: `Revoke ${names[index]}` })
            .element()
            .getBoundingClientRect();
          const deviceRow = page.getByTestId(`access-row-owner:owner-${index}`).element();
          expect(deviceRow.textContent).not.toContain("Full Access");
          expect(deviceRow.textContent).not.toContain("Allow wake from this device");
          expect(deviceRow.querySelector('[role="switch"]')).toBeNull();
          expect(revoke.right).toBeCloseTo(action.right, 0);
          expect(deviceRow.scrollWidth).toBeLessThanOrEqual(deviceRow.clientWidth + 1);
        }
        expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
        await page.screenshot({
          path: `../../../../.vitest-screenshots/local-devices-${mode}-${width}.png`,
          element: container,
        });
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      document.body.style.backgroundColor = "";
      fixture.mode = "dark";
    }
  },
);

test("paired rows omit wake controls and preserve their saved access", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.clearAllMocks();
  fixture.hostState.mockResolvedValue({
    principals: [{ id: "owner", label: "My Mac", wakeOnLan: false }],
    permissions: [],
    targets: [],
    devices: [],
  });
  fixture.owner.setWake.mockResolvedValue({ ok: true });
  await page.viewport(390, 900);
  const container = document.createElement("div");
  Object.assign(container.style, { width: "358px", margin: "16px auto", fontFamily: "sans-serif" });
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<PairDeviceAccessSection serverId="local-host" />));
    await expect.element(page.getByRole("heading", { name: "Full Access devices" })).toBeVisible();
    expect(page.getByRole("switch", { name: /Allow wake/ }).elements()).toHaveLength(0);
    expect(container.textContent).not.toContain("Allow wake from this device");
    await expect.element(page.getByRole("checkbox", { name: "My Mac · owner" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Revoke My Mac" })).toBeVisible();
    expect(fixture.owner.setWake).not.toHaveBeenCalled();
    expect(fixture.owner.revoke).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([320, 1100])(
  "User and Teams retain selection and project icons at %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const title = "Stockroom for international operations and inventory management";
    fixture.hostState.mockResolvedValue({
      principals: [],
      permissions: [],
      targets: [{ workspaceId: "stock", scriptName: "dev", title }],
      devices: [],
    });
    const store = useSessionStore.getState();
    store.initializeSession("local-host", null);
    store.setProjects("local-host", [
      {
        projectId: "p-stockroom",
        projectRootPath: "/stock",
        projectDisplayName: title,
        projectCustomName: null,
        projectKind: "directory",
      },
    ]);
    store.setWorkspaces(
      "local-host",
      new Map([
        [
          "stock",
          {
            id: "stock",
            projectId: "p-stockroom",
            projectRootPath: "/stock",
            projectDisplayName: title,
          } as never,
        ],
      ]),
    );
    await page.viewport(width, 1100);
    const container = document.createElement("div");
    Object.assign(container.style, { width: `${width - 32}px`, margin: "16px auto" });
    document.body.append(container);
    const root = createRoot(container);
    try {
      for (const mode of ["light", "dark"]) {
        fixture.mode = mode;
        container.style.backgroundColor = (
          mode === "dark" ? darkTheme : lightTheme
        ).colors.surface0;
        await act(async () =>
          root.render(<PairDeviceAccessSection key={mode} serverId="local-host" />),
        );
        await act(async () => requestAddDevice());
        await page.getByRole("button", { name: "Viewer — shared apps only", exact: true }).click();
        const choice = page.getByRole("checkbox", { name: title, exact: true });
        await expect.element(choice).toBeVisible();
        await expect
          .poll(() => choice.element().querySelector("img")?.getAttribute("src"))
          .toBe(iconUri);
        await choice.click();
        await page.screenshot({
          path: `../../../../../../../output/invitation-access-20261006/user-${mode}-${width}.png`,
          element: container,
        });
        await page.getByTestId("pair-device-viewer-team").click();
        await expect.element(choice).toHaveAttribute("aria-checked", "true");
        await expect.element(page.getByTestId("pair-device-team-stream-stream")).toBeVisible();
        expect(container.textContent).not.toContain("PAIRING_RUNTIME_UPDATE_REQUIRED");
        await expect
          .poll(() => choice.element().querySelector("img")?.getAttribute("src"))
          .toBe(iconUri);
        await page.screenshot({
          path: `../../../../../../../output/invitation-access-20261006/team-${mode}-${width}.png`,
          element: container,
        });
        expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
      }
    } finally {
      await act(async () => root.unmount());
      container.remove();
      store.clearSession("local-host");
    }
  },
);

test.each([390, 1100])(
  "a limited device is offered, warned about, listed and edited at %ipx",
  async (width) => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.clearAllMocks();
    fixture.mode = "dark";
    fixture.hostState.mockResolvedValue({
      principals: [
        { id: "owner", label: "My Mac" },
        { id: "tablet", label: "Kitchen tablet", toggles: ["chats.read"] },
      ],
      permissions: [],
      targets: [],
      devices: [],
    });
    const approve = vi.fn(async () => ({
      kind: "lyre-owner-v1",
      code: "123456",
      permissions: ["workspace.read"],
      offer: {
        serverId: "local-host",
        daemonPublicKeyB64: "key",
        relayEndpoint: "relay.example:443",
        relayUseTls: true,
      },
    }));
    const setToggles = vi.fn(async () => ({ ok: true }));
    Object.assign(fixture.owner, { approve, setToggles });
    const store = useSessionStore.getState();
    store.initializeSession("local-host", null);
    store.updateSessionServerInfo("local-host", {
      serverId: "local-host",
      hostname: "host",
      version: "0.2.5",
      features: { deviceToggles: true },
    } as never);
    await page.viewport(width, 1400);
    const container = document.createElement("div");
    Object.assign(container.style, {
      width: `${width - 32}px`,
      margin: "16px auto",
      fontFamily: "sans-serif",
      background: darkTheme.colors.surface0,
    });
    document.body.append(container);
    const root = createRoot(container);
    const shot = (name: string) =>
      page.screenshot({
        path: `../../../../.vitest-screenshots/${name}-${width}.png`,
        element: container,
      });
    try {
      await act(async () => root.render(<PairDeviceAccessSection serverId="local-host" />));
      await expect.element(page.getByRole("heading", { name: "Limited devices" })).toBeVisible();
      await expect.element(page.getByText("Can: See chats")).toBeVisible();
      await shot("limited-list");

      await act(async () => requestAddDevice());
      await page.getByRole("button", { name: "Choose what it can do", exact: true }).click();
      const toggle = (name: string) => page.getByRole("switch", { name, exact: true });
      expect(container.textContent).not.toContain("Full control of this computer");
      // Sending needs reading, so it comes on with it, and the warning appears.
      await toggle("Send to chats").click();
      await expect.element(toggle("See chats")).toHaveAttribute("aria-checked", "true");
      await expect.element(page.getByText("Full control of this computer")).toBeVisible();
      await shot("limited-add");
      // Taking reading away takes sending with it.
      await toggle("See chats").click();
      await expect.element(toggle("Send to chats")).toHaveAttribute("aria-checked", "false");
      expect(container.textContent).not.toContain("Full control of this computer");
      await toggle("See files").click();
      await page.getByLabelText("Limited device name").fill("Hall tablet");
      await page.getByRole("button", { name: "Create pairing link" }).click();
      await expect
        .poll(() => approve.mock.calls)
        .toEqual([[{ label: "Hall tablet", toggles: ["files.read"] }]]);

      await page.getByRole("button", { name: "Edit Kitchen tablet" }).click();
      const dialog = page.getByRole("button", { name: "Save changes" });
      await expect.element(dialog).toBeVisible();
      expect(container.scrollWidth).toBeLessThanOrEqual(container.clientWidth + 1);
    } finally {
      await act(async () => root.unmount());
      container.remove();
    }
  },
);
