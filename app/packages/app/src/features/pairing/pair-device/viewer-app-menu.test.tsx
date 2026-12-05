/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ViewerAppMenu } from "./viewer-app-menu";
import type { ShareAppTarget } from "./share-target";

// Host selection/denial tests keep the picker presentation separate. Browser checks
// exercise the real searchable control and its overlay lifecycle.
vi.mock("@/components/ui/select-field", () => {
  interface Option {
    value: ShareAppTarget;
    label: string;
  }
  function OptionButton({
    option,
    onChange,
    disabled,
  }: {
    option: Option;
    onChange: (target: ShareAppTarget) => void;
    disabled: boolean;
  }) {
    const onClick = React.useCallback(() => onChange(option.value), [onChange, option.value]);
    return (
      <button type="button" disabled={disabled} onClick={onClick}>
        {option.value.title}
      </button>
    );
  }
  return {
    SelectField: ({
      options,
      onChange,
      disabled,
    }: {
      options: Option[];
      onChange: (target: ShareAppTarget) => void;
      disabled: boolean;
    }) => (
      <div>
        {options.map((option) => (
          <OptionButton
            key={option.label}
            option={option}
            disabled={disabled}
            onChange={onChange}
          />
        ))}
      </div>
    ),
  };
});

const fixture = vi.hoisted(() => ({
  supported: true,
  versions: false,
  client: { viewerApp: vi.fn() },
  bridge: { hostState: vi.fn(), viewerApps: vi.fn(), selectViewerApp: vi.fn() },
  preview: vi.fn(),
  connected: true,
  previewPending: false,
  savedDefault: undefined as string | undefined,
  previewTarget: null as ShareAppTarget | null,
}));
vi.mock("@/components/ui/combobox", () => ({ ComboboxItem: () => null }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => false,
}));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useLocalDaemonServerId: () => "local" }));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => fixture.client,
  useHostRuntimeIsConnected: () => fixture.connected,
}));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  getClientPreviewBridge: () => fixture.bridge,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: Object.assign(
    (
      selector: (state: {
        sessions: Record<
          string,
          {
            serverInfo: {
              features: { viewerAppSelection: boolean; viewerAppBuildVersions: boolean };
            };
          }
        >;
      }) => unknown,
    ) =>
      selector({
        sessions: {
          remote: {
            serverInfo: {
              features: {
                viewerAppSelection: fixture.supported,
                viewerAppBuildVersions: fixture.versions,
              },
            },
          },
        },
      }),
    { getState: () => ({ sessions: {} }), subscribe: () => () => {} },
  ),
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({ projectId: "project" }),
}));
vi.mock("@/features/app-development/app-preview/default-script", () => ({
  usePreviewDefaultScript: () => ({ scriptName: fixture.savedDefault }),
}));
vi.mock("./share-preview", () => ({
  useSharePreview: ({ target }: { target: ShareAppTarget | null }) => {
    fixture.previewTarget = target;
    return {
      open: fixture.preview,
      isPending: () => fixture.previewPending,
      pending: fixture.previewPending,
      message: null,
    };
  },
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  useDropdownMenuClose: () => () => {},
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuLabel: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    onSelect,
    disabled,
    description,
  }: React.PropsWithChildren<{
    onSelect?: () => void;
    disabled?: boolean;
    description?: string;
  }>) => (
    <>
      <button type="button" onClick={onSelect} disabled={disabled}>
        {children}
      </button>
      {description ? <span>{description}</span> : null}
    </>
  ),
}));
const development = { workspaceId: "w", scriptName: "web", title: "Development", available: true };
const built = {
  workspaceId: "w",
  scriptName: "amble-local-publish:notes",
  title: "Notes build",
  available: true,
  publishedBuild: true as const,
};
const data = { workspaceId: "w", selected: "web", targets: [development, built] };
afterEach(cleanup);
beforeEach(() => {
  fixture.supported = true;
  fixture.versions = false;
  fixture.connected = true;
  fixture.previewPending = false;
  fixture.savedDefault = undefined;
  fixture.previewTarget = null;
  vi.clearAllMocks();
  fixture.client.viewerApp.mockReset().mockResolvedValue(data);
});

it("puts explicit sharing first and opens the invitation form only on selection", async () => {
  const onInvite = vi.fn();
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" onInvite={onInvite} />);
  const invite = view.getByRole("button", { name: "Share app…" });
  expect(view.getAllByRole("button")[0]).toBe(invite);
  expect(view.getByText("Create an invitation for someone.")).toBeTruthy();
  expect(onInvite).not.toHaveBeenCalled();
  fireEvent.click(invite);
  expect(onInvite).toHaveBeenCalledOnce();
  expect(fixture.bridge.selectViewerApp).not.toHaveBeenCalled();
});

it("explains why sharing must happen in the desktop app on a local host", () => {
  const view = render(<ViewerAppMenu serverId="local" workspaceId="w" />);
  expect(view.queryByRole("button", { name: "Share app…" })).toBeNull();
  expect(view.getByText("Invitations are created in the Amble desktop app.")).toBeTruthy();
});

it("keeps sharing disabled with feedback while a preview is opening", () => {
  fixture.previewPending = true;
  const onInvite = vi.fn();
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" onInvite={onInvite} />);
  const invite = view.getByRole("button", { name: "Share app…" }) as HTMLButtonElement;
  expect(invite.disabled).toBe(true);
  expect(view.getByText("Wait for the current change to finish.")).toBeTruthy();
  fireEvent.click(invite);
  expect(onInvite).not.toHaveBeenCalled();
});

it("blocks sharing while the selected app is changing, then restores it", async () => {
  let finish: (value: unknown) => void = () => undefined;
  fixture.client.viewerApp.mockResolvedValueOnce(data).mockReturnValueOnce(
    new Promise<unknown>((resolve) => {
      finish = resolve;
    }),
  );
  const onInvite = vi.fn();
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" onInvite={onInvite} />);
  fireEvent.click(await view.findByRole("button", { name: "Notes build" }));
  const invite = view.getByRole("button", { name: "Share app…" }) as HTMLButtonElement;
  expect(invite.disabled).toBe(true);
  expect(view.getByText("Wait for the current change to finish.")).toBeTruthy();
  fireEvent.click(invite);
  expect(onInvite).not.toHaveBeenCalled();
  await act(async () => finish({ ...data, selected: built.scriptName }));
  expect(invite.disabled).toBe(false);
  fireEvent.click(invite);
  expect(onInvite).toHaveBeenCalledOnce();
});

it("groups built apps first, opts into versions and selects a saved build or a named service", async () => {
  fixture.versions = true;
  const saved = {
    ...built,
    scriptName: `${built.scriptName}@saved`,
    buildVersion: { appId: "notes", releaseId: "saved", createdAt: "2026-10-03T10:00:00.000Z" },
  };
  const secondScript = { ...development, scriptName: "mobile-web", title: "mobile-web" };
  const result = { ...data, targets: [secondScript, built, saved] };
  fixture.client.viewerApp
    .mockResolvedValueOnce(result)
    .mockResolvedValue({ ...result, selected: saved.scriptName });
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" />);
  await view.findByRole("button", { name: "Notes build" });
  const choices = await view.findAllByRole("button");
  expect(choices[0]?.textContent).toBe("Notes build");
  expect(fixture.client.viewerApp).toHaveBeenCalledWith({
    operation: "get",
    workspaceId: "w",
    includeBuildVersions: true,
  });
  fireEvent.click(view.getByRole("button", { name: /Notes build ·/ }));
  await waitFor(() =>
    expect(fixture.client.viewerApp).toHaveBeenCalledWith({
      operation: "select",
      workspaceId: "w",
      scriptName: saved.scriptName,
      expectedScriptName: "web",
      includeBuildVersions: true,
    }),
  );
  expect(view.getByRole("button", { name: "mobile-web" })).toBeTruthy();
});

it("a remote owner selects the exact ready build with the expected saved choice", async () => {
  fixture.client.viewerApp
    .mockResolvedValueOnce(data)
    .mockResolvedValue({ ...data, selected: built.scriptName });
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" />);
  fireEvent.click(await view.findByRole("button", { name: "Notes build" }));
  await waitFor(() =>
    expect(fixture.client.viewerApp).toHaveBeenCalledWith({
      operation: "select",
      workspaceId: "w",
      scriptName: built.scriptName,
      expectedScriptName: "web",
    }),
  );
  expect(view.queryByRole("button", { name: "Share app…" })).toBeNull();
  expect(view.getByText(/Invitations require Full Access and an updated host/)).toBeTruthy();
  expect(fixture.bridge.selectViewerApp).not.toHaveBeenCalled();
  expect(fixture.preview).not.toHaveBeenCalled();
});

it("an unsupported remote host never reads or mutates the local computer's bridge", async () => {
  fixture.supported = false;
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" />);
  expect(await view.findByText(/Update this computer/)).toBeTruthy();
  expect(fixture.bridge.hostState).not.toHaveBeenCalled();
  expect(fixture.bridge.viewerApps).not.toHaveBeenCalled();
  expect(fixture.bridge.selectViewerApp).not.toHaveBeenCalled();
  expect(fixture.client.viewerApp).not.toHaveBeenCalled();
});

it("an unready build is disabled and a failed selection reloads without retrying the mutation", async () => {
  fixture.client.viewerApp
    .mockResolvedValueOnce({ ...data, targets: [development, { ...built, available: false }] })
    .mockRejectedValueOnce(new Error("PREVIEW_TARGET_DENIED"))
    .mockResolvedValue(data);
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" />);
  const choice = await view.findByRole("button", { name: "Notes build" });
  expect((choice as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(choice);
  expect(fixture.client.viewerApp).toHaveBeenCalledTimes(1);
  fireEvent.click(view.getByRole("button", { name: "Development" }));
  await view.findByText(/Couldn't confirm|Couldn’t confirm/);
  await waitFor(() => expect(fixture.client.viewerApp).toHaveBeenCalledTimes(3));
  expect(
    fixture.client.viewerApp.mock.calls.filter(([input]) => input.operation === "select"),
  ).toHaveLength(1);
});

it("a late selection cannot replace the next workspace's app choice", async () => {
  let finish: (value: unknown) => void = () => undefined;
  const pending = new Promise<unknown>((resolve) => {
    finish = resolve;
  });
  const other = { ...development, workspaceId: "other", title: "Other workspace" };
  fixture.client.viewerApp
    .mockResolvedValueOnce(data)
    .mockReturnValueOnce(pending)
    .mockResolvedValue({ workspaceId: "other", selected: "web", targets: [other] });
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" />);
  fireEvent.click(await view.findByRole("button", { name: "Notes build" }));
  view.rerender(<ViewerAppMenu serverId="remote" workspaceId="other" />);
  await view.findByRole("button", { name: "Other workspace" });
  await act(async () => finish({ ...data, selected: built.scriptName }));
  expect(view.queryByRole("button", { name: "Notes build" })).toBeNull();
  expect(view.queryByText(/App for viewers updated/)).toBeNull();
});

it("an unavailable script cannot be selected through the picker's value callback", async () => {
  fixture.client.viewerApp.mockResolvedValue({
    ...data,
    targets: [{ ...development, available: false }, built],
  });
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" />);
  // This presentation stub deliberately invokes onChange even for unavailable
  // options, covering keyboard selection as well as a disabled visual row.
  fireEvent.click(await view.findByRole("button", { name: "Development" }));
  expect(fixture.client.viewerApp).toHaveBeenCalledTimes(1);
  expect(fixture.bridge.selectViewerApp).not.toHaveBeenCalled();
});

it("falls back to the saved default app when no viewer app is selected", async () => {
  const preview = { ...development, scriptName: "preview", title: "Preview" };
  const landing = { ...development, scriptName: "landing", title: "Landing" };
  fixture.client.viewerApp.mockResolvedValue({
    workspaceId: "w",
    selected: null,
    targets: [development, preview, landing],
  });
  const view = render(<ViewerAppMenu serverId="remote" workspaceId="w" />);
  await waitFor(() => expect(fixture.previewTarget?.scriptName).toBe("preview"));
  fixture.savedDefault = "landing";
  view.rerender(<ViewerAppMenu serverId="remote" workspaceId="w" />);
  await waitFor(() => expect(fixture.previewTarget?.scriptName).toBe("landing"));
  expect(
    (view.getByRole("button", { name: "Preview selected app" }) as HTMLButtonElement).disabled,
  ).toBe(false);
  expect(fixture.client.viewerApp).toHaveBeenCalledTimes(1);
});
