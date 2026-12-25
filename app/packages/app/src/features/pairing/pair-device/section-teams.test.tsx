import { requestAddDevice } from "./add-device-request";
import { useSessionStore } from "@/stores/session-store";
/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";
import { PairDeviceAccessSection } from "./section";

void i18n;
vi.mock("@/projects/icons", () => ({ useProjectIcons: () => new Map() }));

const fixture = vi.hoisted(() => ({
  owner: { hostState: vi.fn(), approve: vi.fn(), revoke: vi.fn() },
  preview: {
    hostState: vi.fn(),
    approve: vi.fn(),
    revoke: vi.fn(),
    updateSavedPairings: vi.fn(),
    teamList: vi.fn(
      async (): Promise<{
        teams: Array<{
          id: string;
          name: string;
          createdAt: number;
          inviteExpiresAt: number;
          targets: Array<{ workspaceId: string; scriptName: string }>;
          memberCount: number;
          invitationActive: boolean;
          invitationExpiresAt: number | null;
        }>;
      }> => ({ teams: [] }),
    ),
    teamCreate: vi.fn(),
    teamInvitation: vi.fn(),
    // Present only on a host new enough to name a team's live stream. A test that
    // needs the old host deletes it, because an absent method and an empty list
    // are different faults.
    streamSources: vi.fn(
      async (): Promise<Array<{ id: string; displayLabel?: string }>> => [
        { id: "app-preview", displayLabel: "Field Notes preview" },
      ],
    ),
    teamMembers: vi.fn(
      async (): Promise<{
        members: Array<{
          id: string;
          label: string;
          teamId: string;
          joinMethod: string;
          workspaceId: string;
          scriptName: string;
        }>;
      }> => ({ members: [] }),
    ),
    teamKick: vi.fn(async () => ({ ok: true })),
    teamBan: vi.fn(async () => ({ ok: true })),
    teamBans: vi.fn(async () => ({ bans: [] as unknown[] })),
    teamUnban: vi.fn(async () => ({ ok: true })),
    teamDelete: vi.fn(async () => ({ ok: true })),
  },
  updateOwner: vi.fn(),
  localServerId: "host" as string | null,
  confirm: vi.fn(async () => true),
  clipboard: { setStringAsync: vi.fn() },
  viewerQr: vi.fn(({ link, testID }: { link: string; testID?: string }) => (
    <div data-testid={testID} data-link={link} />
  )),
}));
vi.mock("react-native-unistyles", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-native-unistyles")>();
  const { lightTheme } = await import("@/styles/theme");
  return {
    ...actual,
    withUnistyles:
      (Component: React.ElementType, mapping?: (theme: typeof lightTheme) => object) =>
      (props: Record<string, unknown>) =>
        React.createElement(Component, { ...props, ...(mapping ? mapping(lightTheme) : {}) }),
  };
});
vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => fixture.localServerId,
}));
vi.mock("@/features/remote-routes/remote-access/client", () => ({
  updateOwnerSavedPairings: fixture.updateOwner,
}));
vi.mock("expo-clipboard", () => fixture.clipboard);
vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  isElectronRuntime: () => false,
  getInstalledDesktopAppVersion: () => null,
  getDesktopHost: () => ({ remoteOwner: fixture.owner }),
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => fixture.preview,
  clientPreviewInvitationLink: vi.fn(
    ({ code }: { code: string }) => `amble://preview#invite=${code}`,
  ),
}));
vi.mock("@/features/remote-routes/remote-access/owner-invitation-qr", () => ({
  OwnerInvitationQr: () => null,
}));
vi.mock("./invitation-qr", () => ({ PairingLinkQr: fixture.viewerQr }));
vi.mock("@/utils/confirm-dialog", () => ({ confirmDialog: fixture.confirm }));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    children,
    footer,
    testID,
  }: React.PropsWithChildren<{ visible: boolean; footer?: React.ReactNode; testID?: string }>) =>
    visible ? (
      <div data-testid={testID}>
        {children}
        {footer}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
    accessibilityLabel,
    accessibilityRole,
    accessibilityState,
    testID,
  }: React.PropsWithChildren<{
    disabled?: boolean;
    onPress?: () => void;
    accessibilityLabel?: string;
    accessibilityRole?: string;
    accessibilityState?: { selected?: boolean };
    testID?: string;
  }>) => (
    <button
      type="button"
      data-testid={testID}
      role={accessibilityRole}
      aria-selected={accessibilityState?.selected}
      disabled={disabled}
      onClick={onPress}
      aria-label={accessibilityLabel}
    >
      {children}
    </button>
  ),
}));

// This business fixture uses a semantic switch instead of starting Reanimated's
// visual clock, which can outlive jsdom. Production animation remains unchanged.
vi.mock("@/components/ui/switch", () => ({
  Switch: ({
    value,
    onValueChange,
    disabled = false,
    accessibilityLabel,
    describedBy,
    testID,
  }: React.ComponentProps<typeof import("@/components/ui/switch").Switch>) => {
    const handleClick = React.useCallback(
      (event: React.MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        if (!disabled) onValueChange?.(!value);
      },
      [disabled, onValueChange, value],
    );
    return (
      <button
        type="button"
        role="switch"
        aria-checked={value ?? false}
        aria-label={accessibilityLabel}
        aria-describedby={describedBy}
        data-testid={testID}
        disabled={disabled}
        onClick={handleClick}
      />
    );
  },
}));

beforeEach(() => {
  vi.stubGlobal("React", React);
  fixture.localServerId = "host";
  fixture.owner.hostState.mockReset().mockResolvedValue({ principals: [], permissions: [] });
  fixture.preview.hostState.mockReset().mockResolvedValue({ devices: [], targets: [] });
  fixture.preview.approve.mockReset();
  fixture.preview.teamList.mockReset().mockResolvedValue({ teams: [] });
  fixture.preview.teamCreate.mockReset();
  fixture.preview.teamInvitation.mockReset();
  fixture.preview.streamSources
    .mockReset()
    .mockResolvedValue([{ id: "app-preview", displayLabel: "Field Notes preview" }]);
  fixture.preview.teamMembers.mockReset().mockResolvedValue({ members: [] });
  fixture.preview.teamKick.mockReset().mockResolvedValue({ ok: true });
  fixture.preview.teamBan.mockReset().mockResolvedValue({ ok: true });
  fixture.preview.teamBans.mockReset().mockResolvedValue({ bans: [] });
  fixture.preview.teamUnban.mockReset().mockResolvedValue({ ok: true });
  fixture.preview.teamDelete.mockReset().mockResolvedValue({ ok: true });
  fixture.confirm.mockReset().mockResolvedValue(true);
  fixture.viewerQr.mockClear();
  fixture.clipboard.setStringAsync.mockReset();
});
afterEach(cleanup);

const targets = [{ workspaceId: "notes", scriptName: "dev", title: "Field Notes" }];

/** The name and app every team needs, so a test isolates the stream source. */
function fillTeamBasics(view: ReturnType<typeof render>) {
  fireEvent.change(view.getByLabelText("Team name"), { target: { value: "Field crew" } });
  fireEvent.click(view.getByRole("checkbox", { name: "Field Notes" }));
}

const teamCreateButton = (view: ReturnType<typeof render>) =>
  view.getByTestId("pair-device-team-create") as HTMLButtonElement;

function teamInvitationResult() {
  return {
    code: "team-code",
    teamId: "team-1",
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    offer: {
      serverId: "server-1",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
    },
  };
}

async function openTeamForm(previewState: unknown = { devices: [], targets }) {
  fixture.preview.hostState.mockResolvedValue(previewState);
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(fixture.preview.hostState).toHaveBeenCalledOnce());
  act(() => requestAddDevice());
  fireEvent.click(view.getByRole("button", { name: "Viewer — shared apps only" }));
  expect(view.queryByLabelText("Team name")).toBeNull();
  fireEvent.click(view.getByTestId("pair-device-viewer-team"));
  return view;
}

it("creates a team link with a name, apps, a live stream and expiry, showing QR and expiry", async () => {
  const view = await openTeamForm();
  fillTeamBasics(view);
  // The host names its sources; the owner picks one and the id is passed through.
  const source = await waitFor(() => view.getByTestId("pair-device-team-stream-app-preview"));
  expect(source.textContent).toBe("Field Notes preview");
  fireEvent.click(source);
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  fixture.preview.teamCreate.mockResolvedValue({
    team: {
      id: "team-1",
      name: "Field crew",
      createdAt: Date.now(),
      inviteExpiresAt: expiresAt,
      targets: [{ workspaceId: "notes", scriptName: "dev" }],
    },
  });
  fixture.preview.teamInvitation.mockResolvedValue(teamInvitationResult());
  await waitFor(() => expect(teamCreateButton(view).disabled).toBe(false));
  fireEvent.click(view.getByTestId("pair-device-team-create"));
  await waitFor(() => expect(fixture.preview.teamCreate).toHaveBeenCalledOnce());
  expect(fixture.preview.teamCreate).toHaveBeenCalledWith({
    name: "Field crew",
    expiresInMs: 24 * 60 * 60 * 1000,
    targets: [{ workspaceId: "notes", scriptName: "dev" }],
    streamSourceId: "app-preview",
  });
  expect(fixture.preview.teamInvitation).toHaveBeenCalledWith({ teamId: "team-1" });
  await waitFor(() => expect(fixture.viewerQr).toHaveBeenCalledOnce());
  const link = (fixture.viewerQr.mock.calls[0][0] as { link: string }).link;
  expect(link.startsWith("https://app.amblecode.com/join#teaminvite=")).toBe(true);
  expect(view.getByTestId("pair-device-team-qr").getAttribute("data-link")).toBe(link);
  expect(view.getByTestId("pair-device-team-link")).toBeTruthy();
  expect(view.getByTestId("pair-device-team-expiry-text").textContent).toMatch(/^Expires in/);
  expect(view.getByTestId("pair-device-team-copy")).toBeTruthy();
  // The single-user flow is untouched: no per-app invitations were minted.
  expect(fixture.preview.approve).not.toHaveBeenCalled();
});

it("will not create a team without a live stream, and explains the disabled action", async () => {
  const view = await openTeamForm();
  fillTeamBasics(view);
  await waitFor(() => expect(view.getByTestId("pair-device-team-stream-picker")).toBeTruthy());
  // Name, apps and expiry are all valid, so the source is the only thing missing.
  expect(teamCreateButton(view).disabled).toBe(true);
  const required = view.getByTestId("pair-device-team-stream-required");
  expect(required.textContent).toMatch(/choose a live stream/i);
  fireEvent.click(teamCreateButton(view));
  expect(fixture.preview.teamCreate).not.toHaveBeenCalled();
  expect(fixture.preview.teamInvitation).not.toHaveBeenCalled();
  // Choosing the source is what unblocks it, and the choice is stated, not implied.
  fireEvent.click(view.getByTestId("pair-device-team-stream-app-preview"));
  await waitFor(() => expect(teamCreateButton(view).disabled).toBe(false));
  expect(view.queryByTestId("pair-device-team-stream-required")).toBeNull();
  expect(view.getByTestId("pair-device-team-stream-hint").textContent).toMatch(
    /includes this live stream/i,
  );
  fixture.preview.teamCreate.mockResolvedValue({
    team: {
      id: "team-1",
      name: "Field crew",
      createdAt: Date.now(),
      inviteExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
      targets: [{ workspaceId: "notes", scriptName: "dev" }],
    },
  });
  fixture.preview.teamInvitation.mockResolvedValue(teamInvitationResult());
  fireEvent.click(teamCreateButton(view));
  await waitFor(() => expect(fixture.preview.teamCreate).toHaveBeenCalledOnce());
  expect(fixture.preview.teamCreate.mock.calls[0]?.[0]?.streamSourceId).toBe("app-preview");
});

it("names the host's display label and falls back to the id, marking one choice selected", async () => {
  fixture.preview.streamSources.mockResolvedValue([
    { id: "app-preview", displayLabel: "Field Notes preview" },
    { id: "file-notes-doc" },
  ]);
  const view = await openTeamForm();
  fillTeamBasics(view);
  const labelled = await waitFor(() => view.getByTestId("pair-device-team-stream-app-preview"));
  const unlabelled = view.getByTestId("pair-device-team-stream-file-notes-doc");
  expect(labelled.textContent).toBe("Field Notes preview");
  // No display label: the id is the name, never a host path.
  expect(unlabelled.textContent).toBe("file-notes-doc");
  expect(labelled.getAttribute("aria-selected")).toBe("false");
  fireEvent.click(unlabelled);
  await waitFor(() =>
    expect(
      view.getByTestId("pair-device-team-stream-file-notes-doc").getAttribute("aria-selected"),
    ).toBe("true"),
  );
  expect(
    view.getByTestId("pair-device-team-stream-app-preview").getAttribute("aria-selected"),
  ).toBe("false");
  fixture.preview.teamCreate.mockResolvedValue({
    team: {
      id: "team-1",
      name: "Field crew",
      createdAt: Date.now(),
      inviteExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
      targets: [{ workspaceId: "notes", scriptName: "dev" }],
    },
  });
  fixture.preview.teamInvitation.mockResolvedValue(teamInvitationResult());
  await waitFor(() => expect(teamCreateButton(view).disabled).toBe(false));
  fireEvent.click(teamCreateButton(view));
  await waitFor(() => expect(fixture.preview.teamCreate).toHaveBeenCalledOnce());
  expect(fixture.preview.teamCreate.mock.calls[0]?.[0]?.streamSourceId).toBe("file-notes-doc");
});

it("says a too-old host cannot choose a stream, rather than showing an empty picker", async () => {
  // A host older than the stream-source bridge has no method at all. That is a
  // version problem, not an empty list, and must not read as one.
  const streamSources = fixture.preview.streamSources;
  delete (fixture.preview as { streamSources?: unknown }).streamSources;
  try {
    const view = await openTeamForm();
    fillTeamBasics(view);
    const blocked = await waitFor(() => view.getByTestId("pair-device-team-stream-blocked"));
    expect(blocked.textContent).toMatch(/teams need an updated host/i);
    expect(blocked.textContent).not.toContain("PAIRING_RUNTIME_UPDATE_REQUIRED");
    // No empty picker, and no way to create a team that cannot be used.
    expect(view.queryByTestId("pair-device-team-stream-picker")).toBeNull();
    expect(teamCreateButton(view).disabled).toBe(true);
    fireEvent.click(teamCreateButton(view));
    expect(fixture.preview.teamCreate).not.toHaveBeenCalled();
  } finally {
    fixture.preview.streamSources = streamSources;
  }
});

it("says no live stream is configured when the host reports none", async () => {
  fixture.preview.streamSources.mockResolvedValue([]);
  const view = await openTeamForm();
  fillTeamBasics(view);
  const none = await waitFor(() => view.getByTestId("pair-device-team-stream-none"));
  expect(none.textContent).toMatch(/no live stream configured/i);
  expect(none.textContent).not.toContain("PREVIEW_TARGET_DENIED");
  expect(view.queryByTestId("pair-device-team-stream-picker")).toBeNull();
  expect(teamCreateButton(view).disabled).toBe(true);
  fireEvent.click(teamCreateButton(view));
  expect(fixture.preview.teamCreate).not.toHaveBeenCalled();
});

it("reports an unreadable source list instead of an empty one", async () => {
  fixture.preview.streamSources.mockRejectedValue(new Error("bridge closed"));
  const view = await openTeamForm();
  fillTeamBasics(view);
  const blocked = await waitFor(() => view.getByTestId("pair-device-team-stream-blocked"));
  expect(blocked.textContent).toContain("Use Refresh devices and apps to try again.");
  expect(teamCreateButton(view).disabled).toBe(true);
  // The rest of the section still loaded: a failed optional read is not a dead host.
  expect(view.getByRole("checkbox", { name: "Field Notes" })).toBeTruthy();
  expect(fixture.preview.teamList).toHaveBeenCalled();
});

it("lists teams in Paired devices & apps and opens a member drawer with kick", async () => {
  fixture.preview.teamList.mockResolvedValue({
    teams: [
      {
        id: "team-1",
        name: "Field crew",
        createdAt: 1_700_000_000_000,
        inviteExpiresAt: Date.now() + 3_600_000,
        targets: [{ workspaceId: "notes", scriptName: "dev" }],
        memberCount: 1,
        invitationActive: true,
        invitationExpiresAt: Date.now() + 3_600_000,
      },
    ],
  });
  fixture.preview.hostState.mockResolvedValue({ devices: [], targets });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByTestId("pair-device-team-row-team-1")).toBeTruthy());
  fixture.preview.teamMembers.mockResolvedValue({
    members: [
      {
        id: "device-1",
        label: "Alex phone",
        teamId: "team-1",
        joinMethod: "team",
        workspaceId: "notes",
        scriptName: "dev",
      },
    ],
  });
  fireEvent.click(view.getByTestId("pair-device-team-row-team-1"));
  await waitFor(() =>
    expect(fixture.preview.teamMembers).toHaveBeenCalledWith({ teamId: "team-1" }),
  );
  expect(view.getByTestId("pair-device-team-drawer")).toBeTruthy();
  expect(view.getByText("Alex phone")).toBeTruthy();
  const promote = view.getByTestId("pair-device-team-promote-disabled");
  expect((promote as HTMLButtonElement).disabled).toBe(true);
  expect(view.getByText(/Team members cannot be promoted/i)).toBeTruthy();
  fireEvent.click(view.getByRole("checkbox", { name: "Alex phone · Field Notes" }));
  fireEvent.click(view.getByTestId("pair-device-team-kick"));
  await waitFor(() =>
    expect(fixture.preview.teamKick).toHaveBeenCalledWith({
      teamId: "team-1",
      deviceId: "device-1",
    }),
  );
});

it("shows each team's shared apps and copies a fresh link from the list", async () => {
  const expiresAt = Date.now() + 3_600_000;
  fixture.preview.teamList.mockResolvedValue({
    teams: [
      {
        id: "team-1",
        name: "Field crew",
        createdAt: 1_700_000_000_000,
        inviteExpiresAt: expiresAt,
        targets: [{ workspaceId: "notes", scriptName: "dev" }],
        memberCount: 0,
        invitationActive: true,
        invitationExpiresAt: expiresAt,
      },
    ],
  });
  fixture.preview.hostState.mockResolvedValue({ devices: [], targets });
  fixture.preview.teamInvitation.mockResolvedValue({
    code: "team-code",
    teamId: "team-1",
    expiresAt,
    offer: {
      serverId: "server-1",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.paseo.sh:443",
      relayUseTls: true,
    },
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByTestId("pair-device-team-row-team-1")).toBeTruthy());
  expect(view.getByText(/Field Notes/)).toBeTruthy();
  fireEvent.click(view.getByTestId("pair-device-team-link-team-1"));
  await waitFor(() =>
    expect(fixture.preview.teamInvitation).toHaveBeenCalledWith({ teamId: "team-1" }),
  );
  await waitFor(() => expect(fixture.clipboard.setStringAsync).toHaveBeenCalledOnce());
  const copied = fixture.clipboard.setStringAsync.mock.calls[0][0] as string;
  expect(copied.startsWith("https://app.amblecode.com/join#teaminvite=")).toBe(true);
});

it("lists team and host-wide bans and unbans an identity", async () => {
  fixture.preview.teamList.mockResolvedValue({
    teams: [
      {
        id: "team-1",
        name: "Field crew",
        createdAt: 1_700_000_000_000,
        inviteExpiresAt: Date.now() + 3_600_000,
        targets: [{ workspaceId: "notes", scriptName: "dev" }],
        memberCount: 0,
        invitationActive: false,
        invitationExpiresAt: null,
      },
    ],
  });
  fixture.preview.hostState.mockResolvedValue({ devices: [], targets });
  fixture.preview.teamBans.mockResolvedValue({
    bans: [
      { scope: "team", teamId: "team-1", publicKey: "key-team", label: "Alex phone" },
      { scope: "host", publicKey: "key-host", label: "Sam tablet" },
    ],
  });
  const view = render(<PairDeviceAccessSection serverId="host" />);
  await waitFor(() => expect(view.getByTestId("pair-device-team-row-team-1")).toBeTruthy());
  fireEvent.click(view.getByTestId("pair-device-team-row-team-1"));
  await waitFor(() => expect(fixture.preview.teamBans).toHaveBeenCalledWith({ teamId: "team-1" }));
  expect(view.getByText("Host-wide ban · every team")).toBeTruthy();
  expect(view.getByText(/escalates to a host-wide ban/i)).toBeTruthy();
  fireEvent.click(view.getByTestId("pair-device-team-unban-key-host"));
  await waitFor(() =>
    expect(fixture.preview.teamUnban).toHaveBeenCalledWith({ publicKey: "key-host" }),
  );
});

it.each([false, true])(
  "published team can omit stream; downloads require explicit opt-in %s",
  async (optIn) => {
    const previous = useSessionStore.getState();
    useSessionStore.setState({
      sessions: {
        ...previous.sessions,
        host: {
          projects: new Map(),
          workspaces: new Map(),
          serverInfo: { features: { localPublish: true } },
        },
      },
    } as never);
    try {
      const published = {
        workspaceId: "notes",
        scriptName: "amble-local-publish:notes",
        title: "Field Notes",
        publishedBuild: true,
        buildDownloads: true,
      };
      const view = await openTeamForm({
        devices: [],
        targets: [published],
        buildDownloadsSupported: true,
      });
      fillTeamBasics(view);
      const choice = view.getByTestId("team-build-downloads");
      expect(choice.getAttribute("aria-checked")).toBe("false");
      if (optIn) fireEvent.click(choice);
      expect(view.queryByTestId("pair-device-team-stream-app-preview")).toBeNull();
      fixture.preview.teamCreate.mockResolvedValue({
        team: {
          id: "team-1",
          name: "Field crew",
          targets: [published],
          createdAt: Date.now(),
          inviteExpiresAt: Date.now() + 3600000,
        },
      });
      fixture.preview.teamInvitation.mockResolvedValue(teamInvitationResult());
      await waitFor(() => expect(teamCreateButton(view).disabled).toBe(false));
      fireEvent.click(teamCreateButton(view));
      await waitFor(() => expect(fixture.preview.teamCreate).toHaveBeenCalledOnce());
      expect(fixture.preview.teamCreate).toHaveBeenCalledWith({
        name: "Field crew",
        expiresInMs: 24 * 3600000,
        targets: [{ workspaceId: "notes", scriptName: "amble-local-publish:notes" }],
        ...(optIn ? { allowBuildDownloads: true } : {}),
      });
    } finally {
      useSessionStore.setState(previous, true);
    }
  },
);
it("mixed team retains stream requirement and cannot infer download permission", async () => {
  const previous = useSessionStore.getState();
  useSessionStore.setState({
    sessions: {
      ...previous.sessions,
      host: {
        projects: new Map(),
        workspaces: new Map(),
        serverInfo: { features: { localPublish: true } },
      },
    },
  } as never);
  try {
    const view = await openTeamForm({
      devices: [],
      buildDownloadsSupported: true,
      targets: [
        {
          workspaceId: "notes",
          scriptName: "amble-local-publish:notes",
          title: "Field Notes",
          publishedBuild: true,
          buildDownloads: true,
        },
        { workspaceId: "notes", scriptName: "dev", title: "Development" },
      ],
    });
    fillTeamBasics(view);
    fireEvent.click(view.getByRole("checkbox", { name: "Development" }));
    expect(view.queryByTestId("team-build-downloads")).toBeNull();
    expect(teamCreateButton(view).disabled).toBe(true);
  } finally {
    useSessionStore.setState(previous, true);
  }
});

it("fixture switch preserves input state and leaves no animation after async unmount", async () => {
  const { Switch } = await import("@/components/ui/switch");
  vi.useFakeTimers();
  const frame = vi.spyOn(globalThis, "requestAnimationFrame");
  try {
    const change = vi.fn();
    function Control({ disabled = false }: { disabled?: boolean }) {
      const [value, setValue] = React.useState(false);
      const handleChange = React.useCallback((next: boolean) => {
        change(next);
        setValue(next);
      }, []);
      return (
        <Switch
          value={value}
          disabled={disabled}
          accessibilityLabel="Fixture control"
          onValueChange={handleChange}
        />
      );
    }
    const view = render(<Control />);
    fireEvent.click(view.getByRole("switch", { name: "Fixture control" }));
    expect(change).toHaveBeenCalledWith(true);
    expect(view.getByRole("switch").getAttribute("aria-checked")).toBe("true");
    view.rerender(<Control disabled />);
    fireEvent.click(view.getByRole("switch"));
    expect(change).toHaveBeenCalledTimes(1);
    // A queued close occurs before the frame clock/environment would be retired.
    await Promise.resolve();
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(frame).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    frame.mockRestore();
    vi.useRealTimers();
  }
});
