/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { i18n } from "@/i18n/i18next";

void i18n;

const fixture = vi.hoisted(() => ({
  localServerId: "local" as string | null,
  connected: true,
  /** The host's script records per workspace; `undefined` while they have not arrived. */
  scripts: undefined as { scriptName: string; type: "script" | "service" }[] | undefined,
  remoteOwnerAllowed: false,
  remoteSupported: false,
  shareAllowed: true,
  remoteSelection: false,
  remotePermission: "access.manage",
  remote: { getPreviewAccessState: vi.fn(), approvePreviewAccess: vi.fn() },
  owner: { hostState: vi.fn(), approve: vi.fn() },
  preview: { hostState: vi.fn(), approve: vi.fn(), streamSources: vi.fn(), viewerApps: vi.fn() },
  push: vi.fn(),
  clipboard: vi.fn(),
  openPreview: vi.fn(),
  workflow: null as null | {
    active: boolean;
    status: string;
    open(): boolean | void | Promise<boolean | void>;
  },
}));

vi.mock("@/features/agent-session/agent-workflow-navigation", () => ({
  useAgentWorkflowTarget: (input: NonNullable<typeof fixture.workflow>) => {
    fixture.workflow = input;
  },
}));

vi.mock("@/hooks/use-is-local-daemon", () => ({
  useLocalDaemonServerId: () => fixture.localServerId,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeIsConnected: () => fixture.connected,
  useHostRuntimeClient: () => fixture.remote,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) => {
    const workspaces = {
      get: () => (fixture.scripts ? { scripts: fixture.scripts } : undefined),
    };
    return select({
      sessions: {
        local: { workspaces },
        remote: {
          workspaces,
          serverInfo: {
            permissions: [
              ...(fixture.remoteOwnerAllowed ? [fixture.remotePermission] : []),
              ...(fixture.remoteSelection ? ["workspace.write"] : []),
            ],
            features: {
              previewAccessManagement: fixture.remoteSupported,
              shareAppAllowed: fixture.shareAllowed,
              viewerAppSelection: fixture.remoteSelection,
            },
          },
        },
      },
    });
  },
}));
// The team row is the account service's to offer; it has its own tests.
vi.mock("@/features/account-billing/organizations/share-entry", () => ({
  useTeamShare: () => null,
}));
vi.mock("@/desktop/host", () => ({
  isElectronRuntime: () => false,
  getDesktopHost: () => ({
    clientPreview: fixture.preview,
    remoteOwner: fixture.owner,
  }),
}));
vi.mock("@/features/mobile-viewer/client-preview", async () => ({
  createRemotePreviewSharing: (
    await import("@/features/mobile-viewer/client-preview/owner-sharing")
  ).createRemotePreviewSharing,
  getClientPreviewBridge: () => fixture.preview,
  clientPreviewInvitationLink: ({ code }: { code: string }) => `lyre://preview#invite=${code}`,
}));
vi.mock("@/features/app-development/app-preview/viewing/index", () => ({
  openStudioPreview: fixture.openPreview,
}));
vi.mock("@/features/pairing/invitation-link/relay-link", () => ({
  shareableInvitationLink: (deepLink: string) => `https://app.lyrestudio.net/join#${deepLink}`,
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: fixture.clipboard }));
vi.mock("expo-router", () => ({ router: { push: fixture.push } }));
vi.mock("@/utils/host-routes", () => ({
  buildSettingsHostSectionRoute: (serverId: string, section: string) =>
    `/settings/${serverId}/${section}`,
}));
vi.mock("@/components/adaptive-modal-sheet", () => ({
  AdaptiveModalSheet: ({
    visible,
    onClose,
    children,
  }: React.PropsWithChildren<{ visible: boolean; onClose?: () => void }>) =>
    visible ? (
      <div data-testid="sheet">
        <button type="button" data-testid="sheet-close" onClick={onClose} />
        {children}
      </div>
    ) : null,
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenuItem: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenu: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuTrigger: () => null,
  DropdownMenuSubTrigger: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));
vi.mock("./viewer-app-menu", () => ({
  ViewerAppMenu: ({ onInvite }: { onInvite(): void }) => (
    <button type="button" data-testid="workspace-share-app-button" onClick={onInvite}>
      Invite someone
    </button>
  ),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    disabled,
    onPress,
    testID,
  }: React.PropsWithChildren<{
    disabled?: boolean;
    onPress?: () => void;
    testID?: string;
  }>) => (
    <button type="button" data-testid={testID} disabled={disabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/text-input", () => ({
  EditingTextInput: ({
    initialValue,
    onChangeText,
    testID,
  }: {
    initialValue?: string;
    onChangeText?: (value: string) => void;
    testID?: string;
  }) => {
    const change = React.useCallback(
      (event: React.ChangeEvent<HTMLInputElement>) => onChangeText?.(event.target.value),
      [onChangeText],
    );
    return <input data-testid={testID} defaultValue={initialValue} onChange={change} />;
  },
}));
vi.mock("./invitation-qr", () => ({
  PairingLinkQr: ({ testID }: { testID?: string }) => <div data-testid={testID} />,
}));

vi.stubGlobal("React", React);
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));

import { ShareAppButton, useShareAppSheet } from "./share-app";

type ShareSheet = ReturnType<typeof useShareAppSheet>;

function readSheetHandlers(element: React.ReactElement): {
  onCreate: () => void;
  onCopy: () => void;
  onClose: () => void;
} {
  const props = element.props as {
    onCreate: () => void;
    onCopy: () => void;
    onClose: () => void;
  };
  return { onCreate: props.onCreate, onCopy: props.onCopy, onClose: props.onClose };
}

/**
 * Renders only the sheet and exposes the hook's latest controller, so a test can hold on to the
 * callbacks from an earlier render and invoke them after the scope changed.
 */
function renderShareHook(workspaceId: string, agentWorkflowActive = false) {
  const holder: { current: ShareSheet | null } = { current: null };
  function Harness({ id }: { id: string }) {
    holder.current = useShareAppSheet({
      serverId: "local",
      workspaceId: id,
      agentWorkflowActive,
    });
    return holder.current.sheet;
  }
  const view = render(<Harness id={workspaceId} />);
  return {
    view,
    holder,
    setWorkspace: (id: string) => view.rerender(<Harness id={id} />),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function target(workspaceId: string, scriptName = "web", title = "Storefront") {
  return { workspaceId, scriptName, title };
}

function renderShare(serverId = "local", workspaceId = "ws-1") {
  return render(<ShareAppButton serverId={serverId} workspaceId={workspaceId} label="Share app" />);
}

function openShareSheet(view: ReturnType<typeof renderShare>) {
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
}

beforeEach(() => {
  fixture.workflow = null;
  fixture.localServerId = "local";
  fixture.connected = true;
  fixture.scripts = [{ scriptName: "web", type: "service" }];
  fixture.remoteOwnerAllowed = false;
  fixture.remoteSupported = false;
  fixture.shareAllowed = true;
  fixture.remoteSelection = false;
  fixture.remotePermission = "access.manage";
  fixture.remote.getPreviewAccessState.mockReset().mockResolvedValue({
    targets: [target("ws-1")],
    devices: [],
    selections: [],
    streamSources: [],
  });
  fixture.remote.approvePreviewAccess
    .mockReset()
    .mockResolvedValue({ code: "remote-code", offer: {} });
  fixture.preview.hostState.mockReset().mockResolvedValue({
    devices: [],
    targets: [target("ws-1")],
  });
  fixture.preview.approve.mockReset();
  fixture.preview.viewerApps.mockReset().mockResolvedValue({ selections: [] });
  fixture.openPreview.mockReset().mockResolvedValue(undefined);
  fixture.preview.streamSources.mockReset().mockResolvedValue([]);
  fixture.owner.hostState.mockClear();
  fixture.owner.approve.mockClear();
  fixture.push.mockClear();
  fixture.clipboard.mockReset().mockResolvedValue(undefined);
});

afterEach(cleanup);

it("prepares agent app-only sharing without minting an invitation or replacing an open draft", async () => {
  const { view } = renderShareHook("ws-1", true);
  expect(fixture.workflow?.active).toBe(true);
  act(() => {
    fixture.workflow?.open();
  });
  await waitFor(() => expect(view.getByTestId("workspace-share-app-label")).toBeTruthy());
  expect(fixture.preview.approve).not.toHaveBeenCalled();
  fireEvent.change(view.getByTestId("workspace-share-app-label"), {
    target: { value: "Keep this draft" },
  });
  act(() => {
    fixture.workflow?.open();
  });
  expect((view.getByTestId("workspace-share-app-label") as HTMLInputElement).value).toBe(
    "Keep this draft",
  );
  expect(fixture.preview.approve).not.toHaveBeenCalled();
});

it("does not reopen an in-flight invitation from an agent callback", async () => {
  const pending = deferred<{ code: string; offer: Record<string, never> }>();
  fixture.preview.approve.mockReturnValue(pending.promise);
  const { holder, view } = renderShareHook("ws-1", true);
  act(() => {
    fixture.workflow?.open();
  });
  await waitFor(() => expect(view.getByTestId("workspace-share-app-label")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Viewer" } });
  await waitFor(() =>
    expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  act(() => {
    readSheetHandlers(holder.current!.sheet).onCreate();
    expect(fixture.workflow?.open()).toBe(false);
  });
  expect(fixture.preview.approve).toHaveBeenCalledTimes(1);
  await act(async () => {
    pending.resolve({ code: "one", offer: {} });
  });
});

it.each([
  ["the workspace's records have not arrived", undefined, true],
  ["the workspace has no scripts", [], true],
  ["the workspace has only plain scripts", [{ scriptName: "test", type: "script" as const }], true],
  ["the computer is offline", [{ scriptName: "web", type: "service" as const }], false],
])("renders no Share app control while %s", (_name, scripts, connected) => {
  fixture.scripts = scripts;
  fixture.connected = connected;
  const view = renderShare();
  expect(view.queryByTestId("workspace-share-app-button")).toBeNull();
  expect(fixture.preview.hostState).not.toHaveBeenCalled();
});

it("offers Share app once the host reports an app, without having rendered it before", () => {
  fixture.scripts = undefined;
  const view = renderShare();
  expect(view.queryByTestId("workspace-share-app-button")).toBeNull();
  fixture.scripts = [{ scriptName: "web", type: "service" }];
  view.rerender(<ShareAppButton serverId="local" workspaceId="ws-1" label="Share app" />);
  expect(view.getByTestId("workspace-share-app-button")).toBeTruthy();
});

it("reports no app to the menu and the agent target when there is nothing to share", () => {
  fixture.scripts = [{ scriptName: "test", type: "script" }];
  const { holder } = renderShareHook("ws-1", true);
  expect(holder.current?.hasApp).toBe(false);
  expect(fixture.workflow?.status).toBe("unavailable");
  act(() => {
    expect(fixture.workflow?.open()).toBe(false);
  });
});

it("keeps an open invitation sheet when the connection drops", async () => {
  const view = renderShare();
  openShareSheet(view);
  await waitFor(() => expect(view.getByTestId("sheet")).toBeTruthy());
  fixture.connected = false;
  view.rerender(<ShareAppButton serverId="local" workspaceId="ws-1" label="Share app" />);
  expect(view.queryByTestId("workspace-share-app-button")).toBeNull();
  expect(view.getByTestId("sheet")).toBeTruthy();
});

it("does not render Share app for a remote device that can select apps but has no sharing grant", () => {
  fixture.localServerId = null;
  fixture.remoteSupported = true;
  fixture.remoteSelection = true;
  const view = renderShare("remote");
  expect(view.container.childElementCount).toBe(0);
  expect(fixture.remote.getPreviewAccessState).not.toHaveBeenCalled();
  expect(fixture.remote.approvePreviewAccess).not.toHaveBeenCalled();
});

it("allows an explicitly granted remote device to share an app but retires the sheet when sharing is disabled", async () => {
  fixture.localServerId = null;
  fixture.remoteOwnerAllowed = true;
  fixture.remoteSupported = true;
  fixture.remotePermission = "app.share";
  fixture.remoteSelection = true;
  const view = renderShare("remote");
  openShareSheet(view);
  await waitFor(() => expect(fixture.remote.getPreviewAccessState).toHaveBeenCalled());
  fixture.shareAllowed = false;
  view.rerender(<ShareAppButton serverId="remote" workspaceId="ws-1" label="Share app" />);
  await waitFor(() => expect(view.queryByTestId("workspace-share-app-button")).toBeNull());
  expect(view.queryByTestId("sheet")).toBeNull();
  expect(fixture.remote.approvePreviewAccess).not.toHaveBeenCalled();
});

it("omits a stream scope when the owner has not chosen a source", async () => {
  fixture.preview.streamSources.mockResolvedValue([
    { id: "unity-my-game", displayLabel: "My Game" },
  ]);
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), {
    target: { value: "Alex" },
  });
  await waitFor(() =>
    expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => expect(fixture.preview.approve).toHaveBeenCalled());
  // Never inferred: without an explicit choice the share stays web-service only.
  expect(fixture.preview.approve.mock.calls[0]?.[0]).not.toHaveProperty("streamScope");
});

it("sends the owner's chosen stream source and interaction level, and never a sibling", async () => {
  fixture.preview.streamSources.mockResolvedValue([
    { id: "unity-my-game", displayLabel: "My Game" },
    { id: "file-notes-doc", displayLabel: "Notes" },
  ]);
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() =>
    expect(view.getByTestId("workspace-share-app-stream-unity-my-game")).toBeTruthy(),
  );
  // The picker is only offered when the host actually configures sources.
  expect(view.queryByTestId("workspace-share-app-stream-file-notes-doc")).toBeTruthy();
  fireEvent.click(view.getByTestId("workspace-share-app-stream-unity-my-game"));
  fireEvent.change(view.getByTestId("workspace-share-app-label"), {
    target: { value: "Alex" },
  });
  await waitFor(() =>
    expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => expect(fixture.preview.approve).toHaveBeenCalled());
  expect(fixture.preview.approve.mock.calls[0]?.[0]?.streamScope).toEqual({
    sourceId: "unity-my-game",
    grant: "control",
  });
});

it("clears the stream choice so a web-only share stays reachable", async () => {
  fixture.preview.streamSources.mockResolvedValue([{ id: "unity-my-game" }]);
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  const source = await waitFor(() => view.getByTestId("workspace-share-app-stream-unity-my-game"));
  fireEvent.click(source);
  expect(view.getByTestId("workspace-share-app-stream-hint")).toBeTruthy();
  fireEvent.click(view.getByTestId("workspace-share-app-stream-unity-my-game"));
  expect(view.queryByTestId("workspace-share-app-stream-hint")).toBeNull();
});

it("never offers remote sharing without negotiated Owner authority, even for a coincident workspace", () => {
  const view = renderShare("remote", "ws-1");
  expect(view.queryByTestId("workspace-share-app-button")).toBeNull();
  expect(fixture.preview.hostState).not.toHaveBeenCalled();
  expect(fixture.preview.approve).not.toHaveBeenCalled();
});

it("never offers sharing while the local owner identity is unresolved", () => {
  fixture.localServerId = null;
  const view = renderShare("local", "ws-1");
  expect(view.queryByTestId("workspace-share-app-button")).toBeNull();
  expect(fixture.preview.hostState).not.toHaveBeenCalled();
});

it("reads the host's apps on open but mints nothing until the user asks", async () => {
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(fixture.preview.hostState).toHaveBeenCalledTimes(1));
  expect(fixture.preview.approve).not.toHaveBeenCalled();
  expect(fixture.owner.approve).not.toHaveBeenCalled();
});

it("creates only an app-scoped invitation on the explicit press", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());

  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
  expect(view.getByText("Name the person or device (required)")).toBeTruthy();
  expect(view.getByTestId("workspace-share-app-label-hint").textContent).toContain(
    "Enter a person or device name",
  );
  fireEvent.change(view.getByTestId("workspace-share-app-label"), {
    target: { value: "Alex's phone" },
  });
  expect(view.queryByTestId("workspace-share-app-label-hint")).toBeNull();
  fireEvent.click(view.getByTestId("workspace-share-app-create"));

  await waitFor(() =>
    expect(fixture.preview.approve).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      scriptName: "web",
      label: "Alex's phone",
    }),
  );
  expect(fixture.owner.approve).not.toHaveBeenCalled();
  expect(fixture.preview.approve).toHaveBeenCalledTimes(1);
});

it("shows pre-dispatch host unavailability without issuing an invitation", async () => {
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fixture.connected = false;
  view.rerender(<ShareAppButton serverId="local" workspaceId="ws-1" label="Share app" />);
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  expect(fixture.preview.approve).not.toHaveBeenCalled();
  expect(view.getByTestId("workspace-share-app-status").textContent).toContain(
    "Reconnect it before creating an invitation.",
  );
});

it("blocks a second invitation after a lost response and links to management", async () => {
  fixture.preview.approve.mockRejectedValue(new Error("PREVIEW_CONNECTION_TIMEOUT"));
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() =>
    expect(view.getByTestId("workspace-share-app-status").textContent).toContain(
      "PREVIEW_CONNECTION_TIMEOUT",
    ),
  );
  expect(view.getByTestId("workspace-share-app-status").textContent).not.toContain("try again");
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(view.getByTestId("sheet-close"));
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(view.getByTestId("workspace-share-app-manage"));
  expect(fixture.push).toHaveBeenCalledWith("/settings/local/daemon");
  expect(fixture.preview.approve).toHaveBeenCalledTimes(1);
});

it("keeps the generic host code unknown, with a Web Access hint, and stays blocked", async () => {
  fixture.preview.approve.mockRejectedValue(
    new Error("Couldn't read or change app-only access. (PREVIEW_ACCESS_UNAVAILABLE)"),
  );
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => {
    const text = view.getByTestId("workspace-share-app-status").textContent ?? "";
    expect(text).toContain("The invitation result is unknown");
    expect(text).toContain("If Web Access is off, turn it on in Settings > Permissions first.");
    expect(text).toContain("(PREVIEW_ACCESS_UNAVAILABLE)");
    expect(text).not.toContain("PAIR_DEVICE_FAILED");
  });
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
});

it("reports the host's Web Access refusal plainly and allows another try", async () => {
  fixture.preview.approve.mockRejectedValueOnce(
    new Error(
      "Error invoking remote method 'lyre:client-preview:approve': Error: WEB_ACCESS_UNAVAILABLE",
    ),
  );
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() =>
    expect(view.getByTestId("workspace-share-app-status").textContent).toContain(
      "Web Access is off",
    ),
  );
  const status = view.getByTestId("workspace-share-app-status").textContent ?? "";
  expect(status).toContain("no invitation was created");
  expect(status).toContain("WEB_ACCESS_UNAVAILABLE");
  expect(status).not.toContain("unknown");
  expect(status).not.toContain("PAIR_DEVICE_FAILED");
  // Nothing was created, so the person can try again once Web Access is on.
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(
    false,
  );
  fixture.preview.approve.mockResolvedValueOnce({ code: "abc", offer: {} });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => expect(fixture.preview.approve).toHaveBeenCalledTimes(2));
});

it("treats closing an in-flight invitation as unknown on reopen", async () => {
  const pending = deferred<{ code: string }>();
  fixture.preview.approve.mockReturnValue(pending.promise);
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  expect(fixture.preview.approve).toHaveBeenCalledTimes(1);
  fireEvent.click(view.getByTestId("sheet-close"));
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
  await act(async () => pending.resolve({ code: "lost-link" }));
  expect(view.getByTestId("workspace-share-app-status").textContent).toContain("result is unknown");
  fireEvent.click(view.getByTestId("workspace-share-app-manage"));
  expect(fixture.push).toHaveBeenCalledWith("/settings/local/daemon");
  expect(fixture.preview.approve).toHaveBeenCalledTimes(1);
});

it("fails closed when the workspace has no unique prepared target", async () => {
  fixture.preview.hostState.mockResolvedValue({
    devices: [],
    targets: [target("ws-1"), target("ws-1", "api")],
  });
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-manage")).toBeTruthy());
  expect(view.queryByTestId("workspace-share-app-create")).toBeNull();
  expect(fixture.preview.approve).not.toHaveBeenCalled();
});

it("does not leak a late success into a closed or reopened sheet", async () => {
  const approve = deferred<{ code: string; offer: unknown }>();
  fixture.preview.approve.mockReturnValue(approve.promise);
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));

  fireEvent.click(view.getByTestId("sheet-close"));
  await waitFor(() => expect(view.queryByTestId("workspace-share-app-create")).toBeNull());

  approve.resolve({ code: "late", offer: {} });
  await Promise.resolve();
  await Promise.resolve();
  expect(view.queryByTestId("workspace-share-app-link")).toBeNull();
  expect(view.queryByTestId("workspace-share-app-status")).toBeNull();
});

it("does not leak a late failure into a closed sheet", async () => {
  const approve = deferred<{ code: string; offer: unknown }>();
  fixture.preview.approve.mockReturnValue(approve.promise);
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  fireEvent.click(view.getByTestId("sheet-close"));

  approve.reject(new Error("late failure"));
  await Promise.resolve();
  await Promise.resolve();
  expect(view.queryByTestId("workspace-share-app-status")).toBeNull();
});

it("closes and clears when the host identity changes while open", async () => {
  const view = renderShare("local", "ws-1");
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());

  fixture.localServerId = "other";
  view.rerender(<ShareAppButton serverId="local" workspaceId="ws-1" label="Share app" />);
  await waitFor(() => expect(view.queryByTestId("sheet")).toBeNull());
  expect(view.queryByTestId("workspace-share-app-button")).toBeNull();
});

it("closes and clears when the workspace changes while open", async () => {
  const view = renderShare("local", "ws-1");
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());

  view.rerender(<ShareAppButton serverId="local" workspaceId="ws-2" label="Share app" />);
  await waitFor(() => expect(view.queryByTestId("sheet")).toBeNull());
  expect(view.queryByTestId("workspace-share-app-link")).toBeNull();
});

it("a stale finally cannot clear another workspace's request busy flag", async () => {
  const first = deferred<{ code: string; offer: unknown }>();
  const second = deferred<{ code: string; offer: unknown }>();
  fixture.preview.approve.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const view = renderShare();

  // First request.
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);

  // Move to another workspace; the prior scope remains uncertain, while the new one is independent.
  fireEvent.click(view.getByTestId("sheet-close"));
  fixture.preview.hostState.mockResolvedValue({
    devices: [],
    targets: [target("ws-1"), target("ws-2")],
  });
  view.rerender(<ShareAppButton serverId="local" workspaceId="ws-2" label="Share app" />);
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Sam" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);

  // The first request settles late; it must not clear the replacement's busy flag.
  first.resolve({ code: "first", offer: {} });
  await Promise.resolve();
  await Promise.resolve();
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);

  second.resolve({ code: "second", offer: {} });
  await waitFor(() =>
    expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(view.getByTestId("sheet-close"));
  view.rerender(<ShareAppButton serverId="local" workspaceId="ws-1" label="Share app" />);
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
  expect(fixture.preview.approve).toHaveBeenCalledTimes(2);
});

it("copies only the current explicit invitation", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  expect(view.queryByTestId("workspace-share-app-copy")).toBeNull();

  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-copy")).toBeTruthy());

  fireEvent.click(view.getByTestId("workspace-share-app-copy"));
  await waitFor(() =>
    expect(fixture.clipboard).toHaveBeenCalledWith(
      "https://app.lyrestudio.net/join#lyre://preview#invite=abc",
    ),
  );
});

it("retires pending work on unmount without leaking into a later mount", async () => {
  const approve = deferred<{ code: string; offer: unknown }>();
  fixture.preview.approve.mockReturnValue(approve.promise);
  const view = renderShare();
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));

  view.unmount();
  approve.resolve({ code: "late", offer: {} });
  await Promise.resolve();
  await Promise.resolve();

  const next = renderShare();
  fireEvent.click(next.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(next.getByTestId("workspace-share-app-create")).toBeTruthy());
  expect(next.queryByTestId("workspace-share-app-link")).toBeNull();
});

it("refuses a synchronous create captured before the workspace changed", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const { view, holder, setWorkspace } = renderShareHook("ws-1");
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });

  const staleCreate = readSheetHandlers(holder.current!.sheet).onCreate;
  setWorkspace("ws-2");
  await act(async () => {
    staleCreate();
  });
  expect(fixture.preview.approve).not.toHaveBeenCalled();
});

it("refuses a synchronous create captured before local-owner availability was lost", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const { view, holder, setWorkspace } = renderShareHook("ws-1");
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });

  const staleCreate = readSheetHandlers(holder.current!.sheet).onCreate;
  fixture.localServerId = "other";
  setWorkspace("ws-1");
  await act(async () => {
    staleCreate();
  });
  expect(fixture.preview.approve).not.toHaveBeenCalled();
});

it("refuses a stale copy after the workspace changed", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const { view, holder, setWorkspace } = renderShareHook("ws-1");
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-copy")).toBeTruthy());

  const staleCopy = readSheetHandlers(holder.current!.sheet).onCopy;
  setWorkspace("ws-2");
  await act(async () => {
    staleCopy();
  });
  expect(fixture.clipboard).not.toHaveBeenCalled();
});

it("keeps create working through a React StrictMode setup/cleanup cycle", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const view = render(
    <React.StrictMode>
      <ShareAppButton serverId="local" workspaceId="ws-1" label="Share app" />
    </React.StrictMode>,
  );
  fireEvent.click(view.getByTestId("workspace-share-app-button"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => expect(fixture.preview.approve).toHaveBeenCalledTimes(1));
});

it("refuses a captured create after the same workspace is closed and reopened", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const { view, holder } = renderShareHook("ws-1");
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  const stale = readSheetHandlers(holder.current!.sheet);

  await act(async () => stale.onClose());
  await waitFor(() => expect(view.queryByTestId("workspace-share-app-create")).toBeNull());

  // Same host + workspace, so scope and `open` are true again: only the sheet generation differs.
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  await act(async () => stale.onCreate());
  expect(fixture.preview.approve).not.toHaveBeenCalled();

  // The current sheet's own action still works.
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => expect(fixture.preview.approve).toHaveBeenCalledTimes(1));
});

it("refuses a captured create after unmount", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const { view, holder } = renderShareHook("ws-1");
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  const stale = readSheetHandlers(holder.current!.sheet);

  view.unmount();
  await act(async () => stale.onCreate());
  expect(fixture.preview.approve).not.toHaveBeenCalled();
});

it("issues at most one approval when create is pressed twice before a rerender", async () => {
  const approve = deferred<{ code: string; offer: unknown }>();
  fixture.preview.approve.mockReturnValue(approve.promise);
  const { view, holder } = renderShareHook("ws-1");
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  const handlers = readSheetHandlers(holder.current!.sheet);

  await act(async () => {
    handlers.onCreate();
    handlers.onCreate();
  });
  expect(fixture.preview.approve).toHaveBeenCalledTimes(1);

  approve.resolve({ code: "abc", offer: {} });
  await Promise.resolve();
});

it("refuses a captured copy after the same workspace is closed and reopened", async () => {
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const { view, holder } = renderShareHook("ws-1");
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() => expect(view.getByTestId("workspace-share-app-copy")).toBeTruthy());
  const stale = readSheetHandlers(holder.current!.sheet);

  await act(async () => stale.onClose());
  await waitFor(() => expect(view.queryByTestId("workspace-share-app-copy")).toBeNull());
  await act(async () => holder.current?.openSheet());
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());

  await act(async () => stale.onCopy());
  expect(fixture.clipboard).not.toHaveBeenCalled();
});

it("blocks a further invitation after an unknown result", async () => {
  fixture.preview.approve.mockRejectedValue(new Error("PREVIEW_CONNECTION_TIMEOUT"));
  const view = renderShare();
  openShareSheet(view);
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Sam" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));

  await waitFor(() =>
    expect(view.getByTestId("workspace-share-app-status").textContent).toContain(
      "The invitation result is unknown",
    ),
  );
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
});

it("keeps the host's code and points to Web Access when app-only access is unavailable", async () => {
  fixture.preview.approve.mockRejectedValue(
    new Error("Couldn't read or change app-only access. (PREVIEW_ACCESS_UNAVAILABLE)"),
  );
  const view = renderShare();
  openShareSheet(view);
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Sam" } });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));

  await waitFor(() => {
    const text = view.getByTestId("workspace-share-app-status").textContent ?? "";
    expect(text).toContain("The invitation result is unknown");
    expect(text).toContain("turn it on in Settings > Permissions");
    expect(text).toContain("(PREVIEW_ACCESS_UNAVAILABLE)");
    expect(text).not.toContain("PAIR_DEVICE_FAILED");
  });
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
});

it("the invitation form uses the host’s selected build without presenting source selection", async () => {
  fixture.preview.hostState.mockResolvedValue({
    devices: [],
    targets: [
      target("ws-1", "web", "Development app"),
      { ...target("ws-1", "amble-local-publish:notes", "Published Notes"), publishedBuild: true },
    ],
  });
  fixture.preview.streamSources.mockResolvedValue([
    { id: "game", displayLabel: "Legacy live stream" },
  ]);
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  fixture.preview.viewerApps.mockResolvedValue({
    selections: [{ workspaceId: "ws-1", scriptName: "amble-local-publish:notes" }],
  });
  const view = renderShare();
  openShareSheet(view);
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  expect(view.queryByText(/Development app/)).toBeNull();
  expect(view.queryByText("Legacy live stream")).toBeNull();
  fireEvent.change(view.getByTestId("workspace-share-app-label"), {
    target: { value: "Team member" },
  });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() =>
    expect(fixture.preview.approve).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      scriptName: "amble-local-publish:notes",
      label: "Team member",
    }),
  );
});

it("an app-specific Share action stays bound to its reserved target", async () => {
  fixture.preview.hostState.mockResolvedValue({
    devices: [],
    targets: [
      target("ws-1", "web", "Development app"),
      { ...target("ws-1", "amble-local-publish:notes", "Published Notes"), publishedBuild: true },
    ],
  });
  fixture.preview.approve.mockResolvedValue({ code: "abc", offer: {} });
  const view = render(
    <ShareAppButton
      serverId="local"
      workspaceId="ws-1"
      scriptName="amble-local-publish:notes"
      label="Share app"
    />,
  );
  openShareSheet(view);
  await waitFor(() => expect(view.getByTestId("workspace-share-app-create")).toBeTruthy());
  expect(view.queryByText("Development app")).toBeNull();
  expect(view.queryByText("Choose the exact app to share.")).toBeNull();
  fireEvent.change(view.getByTestId("workspace-share-app-label"), {
    target: { value: "Team member" },
  });
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() =>
    expect(fixture.preview.approve).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      scriptName: "amble-local-publish:notes",
      label: "Team member",
    }),
  );
});

it("creates a remote Owner invitation on the selected host without using local approval", async () => {
  fixture.remoteOwnerAllowed = true;
  fixture.remoteSupported = true;
  fixture.localServerId = null;
  const view = renderShare("remote", "ws-1");
  openShareSheet(view);
  await waitFor(() => expect(fixture.remote.getPreviewAccessState).toHaveBeenCalledOnce());
  expect(fixture.remote.approvePreviewAccess).not.toHaveBeenCalled();
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  await waitFor(() =>
    expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  fireEvent.click(view.getByTestId("workspace-share-app-create"));
  await waitFor(() =>
    expect(fixture.remote.approvePreviewAccess).toHaveBeenCalledExactlyOnceWith({
      workspaceId: "ws-1",
      scriptName: "web",
      label: "Alex",
    }),
  );
  expect(fixture.preview.hostState).not.toHaveBeenCalled();
  expect(fixture.preview.approve).not.toHaveBeenCalled();
});

it("retires a remote sheet when Owner authority is revoked", async () => {
  fixture.remoteOwnerAllowed = true;
  fixture.remoteSupported = true;
  const view = renderShare("remote", "ws-1");
  openShareSheet(view);
  await waitFor(() => expect(fixture.remote.getPreviewAccessState).toHaveBeenCalled());
  fixture.remoteOwnerAllowed = false;
  view.rerender(<ShareAppButton serverId="remote" workspaceId="ws-1" label="Share app" />);
  expect(view.queryByTestId("workspace-share-app-create")).toBeNull();
  expect(fixture.remote.approvePreviewAccess).not.toHaveBeenCalled();
});

it("explains an unavailable remote app and prevents invitation dispatch", async () => {
  fixture.remoteOwnerAllowed = true;
  fixture.remoteSupported = true;
  fixture.remote.getPreviewAccessState.mockResolvedValue({
    remotePreview: true,
    devices: [],
    nativeTargets: [],
    streamSources: [],
    selections: [],
    targets: [{ ...target("ws-1"), available: false }],
  });
  const view = renderShare("remote", "ws-1");
  openShareSheet(view);
  await waitFor(() => expect(view.getByText(/This app is unavailable/)).toBeTruthy());
  fireEvent.change(view.getByTestId("workspace-share-app-label"), { target: { value: "Alex" } });
  expect((view.getByTestId("workspace-share-app-create") as HTMLButtonElement).disabled).toBe(true);
  expect(fixture.remote.approvePreviewAccess).not.toHaveBeenCalled();
});

it.each([
  ["the Share dialog", true],
  ["an app's share form", false],
])("keeps loading %s, and a retry does not discard the first answer", async (_name, shared) => {
  vi.useFakeTimers();
  try {
    let answer = (_state: unknown) => {};
    const state = await fixture.preview.hostState();
    fixture.preview.hostState.mockReset();
    fixture.preview.hostState
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockReturnValue(new Promise(() => undefined));
    const view = render(
      <ShareAppButton
        serverId="local"
        workspaceId="ws-1"
        label="Share app"
        sharedContent={shared}
      />,
    );
    openShareSheet(view);
    expect(view.queryByTestId("workspace-share-app-retry")).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(120_000));
    await act(async () => {
      fireEvent.click(view.getByTestId("workspace-share-app-retry"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fixture.preview.hostState).toHaveBeenCalledTimes(2);

    await act(async () => {
      answer(state);
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(view.queryByTestId("workspace-share-app-retry")).toBeNull();
    expect(view.getByTestId("sheet").textContent).toContain("Storefront");
  } finally {
    vi.useRealTimers();
  }
});
