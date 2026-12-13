/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { PreviewStartPanel } from "./start-app";
import { previewProjectKey } from "./targets/model";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { readPreviewDefaultScript, usePreviewDefaultScripts } from "./default-script";

const h = vi.hoisted(() => ({
  scripts: { current: [] as WorkspaceScriptPayload[] },
  start: vi.fn(),
  revealTerminal: vi.fn(),
  nativeProject: false,
  connected: true,
  perClientInstancesSupported: false,
  client: {},
}));

vi.mock("@/runtime/host-features", () => ({
  useHostFeature: () => h.perClientInstancesSupported,
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => h.client,
  useHostRuntimeIsConnected: () => h.connected,
  useHostRuntimeSnapshot: () => ({ activeConnection: null }),
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({
    scripts: h.scripts.current,
    projectId: "project-1",
    name: "Harbor",
  }),
}));
vi.mock("@/navigation/settings-navigation", () => ({ openProjectSettings: vi.fn() }));
vi.mock("@/constants/layout", () => ({
  useIsCompactFormFactor: () => false,
  WORKSPACE_SECONDARY_HEADER_HEIGHT: 44,
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async () => null,
    setItem: async () => undefined,
    removeItem: async () => undefined,
  },
}));
vi.mock("@/components/ui/select-field", () => ({
  SelectField: ({
    value,
    options,
    onChange,
    label,
  }: {
    value: string | null;
    options: { id: string; value: string; label: string; description?: string }[];
    onChange(value: string): void;
    label: string;
  }) => {
    const change = React.useCallback(
      (event: React.ChangeEvent<HTMLSelectElement>) => onChange(event.target.value),
      [onChange],
    );
    return (
      <select aria-label={label} value={value ?? ""} onChange={change}>
        <option value="">Choose a script</option>
        {options.map((option) => (
          <option key={option.id} value={option.value}>
            {option.label} {option.description}
          </option>
        ))}
      </select>
    );
  },
}));
vi.mock("./startup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./startup")>()),
  startProjectPreview: h.start,
}));
vi.mock("./terminal-placement", () => ({ revealPreviewTerminal: h.revealTerminal }));
vi.mock("./not-running-graphic", () => ({ NotRunningGraphic: () => null }));
// The start panel's own behavior is under test; its toolbar has its own suites and reaches
// pane, diagnosis and layout modules this fixture does not provide.
vi.mock("./toolbar", () => ({ StudioToolbar: () => null }));
vi.mock("./native-preview-screen", () => ({
  NativePreviewScreen: ({ onDetected }: { onDetected?(value: boolean): void }) => {
    React.useEffect(() => onDetected?.(h.nativeProject), [onDetected]);
    return <div>Native target controls</div>;
  },
}));
vi.mock("@/components/ui/loading-spinner", () => ({ LoadingSpinner: () => null }));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    onPress,
    disabled,
    testID,
    accessibilityLabel,
  }: React.PropsWithChildren<{
    onPress?: () => void;
    disabled?: boolean;
    testID?: string;
    accessibilityLabel?: string;
  }>) => (
    <button
      type="button"
      data-testid={testID}
      aria-label={accessibilityLabel}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));

function service(overrides: Partial<WorkspaceScriptPayload> = {}): WorkspaceScriptPayload {
  return {
    scriptName: "preview",
    type: "service",
    hostname: "localhost",
    port: 5173,
    lifecycle: "running",
    health: "healthy",
    terminalId: "terminal-preview",
    ...overrides,
  } as WorkspaceScriptPayload;
}

beforeEach(async () => {
  await usePreviewDefaultScripts.persist.rehydrate();
  usePreviewDefaultScripts.setState({ byProject: {} });
  h.connected = true;
  h.perClientInstancesSupported = false;
  h.scripts.current = [];
  h.start.mockReset();
  h.revealTerminal.mockReset();
  h.nativeProject = false;
});
afterEach(cleanup);

describe("PreviewStartPanel", () => {
  it("keeps native screens out of the Script side and points at the switch instead", () => {
    h.nativeProject = true;
    const view = render(
      <PreviewStartPanel serverId="host-1" workspaceId="workspace-1" onStarted={vi.fn()} />,
    );
    expect(view.getByRole("button", { name: "Open Project settings" })).toBeTruthy();
    expect(view.queryByText("Native target controls")).toBeNull();
    expect(view.getByText("No preview script yet")).toBeTruthy();
  });
  it("starts the selected service and hands the resolved URL back to the pane", async () => {
    h.scripts.current = [service()];
    h.start.mockImplementation(async (input) => {
      input.onServiceTerminalAvailable("backend-terminal");
      input.onServiceTerminalAvailable("frontend-terminal");
      return service();
    });
    const onStarted = vi.fn();
    const rememberTerminal = vi.fn();
    h.revealTerminal.mockImplementation(({ terminalId }) => {
      expect(rememberTerminal).toHaveBeenCalledWith(terminalId);
    });
    const view = render(
      <PreviewStartPanel
        serverId="host-1"
        workspaceId="workspace-1"
        onStarted={onStarted}
        onServiceTerminalAvailable={rememberTerminal}
      />,
    );
    const button = view.getByTestId("preview-start-app") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(h.start).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(h.start).toHaveBeenCalledWith(
        expect.objectContaining({ scriptName: "preview", workspaceId: "workspace-1" }),
      ),
    );
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith("http://localhost:5173", "preview"));
    expect(h.revealTerminal.mock.calls).toEqual([
      [{ workspaceKey: "host-1:workspace-1", terminalId: "backend-terminal", isCompact: false }],
      [{ workspaceKey: "host-1:workspace-1", terminalId: "frontend-terminal", isCompact: false }],
    ]);
  });

  it("disables Start app when the workspace has no app service", () => {
    const view = render(
      <PreviewStartPanel serverId="host-1" workspaceId="workspace-1" onStarted={vi.fn()} />,
    );
    expect(view.queryByTestId("preview-start-app")).toBeNull();
    expect(view.getByRole("button", { name: "Open Project settings" })).toBeTruthy();
    expect(h.start).not.toHaveBeenCalled();
  });

  it("surfaces a failed start instead of navigating the pane", async () => {
    h.scripts.current = [service()];
    h.start.mockRejectedValue(new Error("PREVIEW_START_FAILED: The app did not start."));
    const onStarted = vi.fn();
    const view = render(
      <PreviewStartPanel serverId="host-1" workspaceId="workspace-1" onStarted={onStarted} />,
    );
    fireEvent.click(view.getByTestId("preview-start-app"));
    await waitFor(() =>
      expect(view.getByRole("alert").textContent).toContain("The app did not start."),
    );
    expect(view.getByTestId("preview-start-error-code").textContent).toBe("PREVIEW_START_FAILED");
    expect(onStarted).not.toHaveBeenCalled();
  });
});

it.each([true, false])(
  "starts a private preview only on explicit Start (supported: %s)",
  async (supported) => {
    h.perClientInstancesSupported = supported;
    h.scripts.current = [service({ backendMode: "per-client" })];
    const onStarted = vi.fn();
    const view = render(
      <PreviewStartPanel serverId="host-1" workspaceId="workspace-1" onStarted={onStarted} />,
    );
    expect(onStarted).not.toHaveBeenCalled();
    expect(h.start).not.toHaveBeenCalled();
    fireEvent.click(view.getByRole("button", { name: "Start preview" }));
    if (supported) {
      await waitFor(() => expect(onStarted).toHaveBeenCalledWith("about:blank", "preview"));
    } else {
      await waitFor(() => expect(view.getByRole("alert")).toBeTruthy());
      expect(view.getByTestId("preview-start-error-code").textContent).toBe(
        "PREVIEW_INSTANCE_UNSUPPORTED",
      );
      expect(onStarted).not.toHaveBeenCalled();
    }
    expect(h.start).not.toHaveBeenCalled();
  },
);

it("consumes automatic start before running and never retries a failed attempt automatically", async () => {
  h.scripts.current = [service()];
  const consumed = vi.fn();
  h.start.mockImplementation(async () => {
    expect(consumed).toHaveBeenCalledTimes(1);
    throw new Error("PREVIEW_START_FAILED: Try again.");
  });
  const props = {
    serverId: "host-1",
    workspaceId: "workspace-1",
    autoStart: true,
    onStarted: vi.fn(),
    onAutoStartConsumed: consumed,
  };
  const view = render(<PreviewStartPanel {...props} />);
  await waitFor(() => expect(view.getByRole("alert")).toBeTruthy());
  view.rerender(<PreviewStartPanel {...props} />);
  expect(h.start).toHaveBeenCalledTimes(1);
  fireEvent.click(view.getByTestId("preview-start-app"));
  await waitFor(() => expect(h.start).toHaveBeenCalledTimes(2));
  expect(consumed).toHaveBeenCalledTimes(1);
});

it.each([
  { autoStart: false, idleStopped: false },
  { autoStart: true, idleStopped: true },
])("leaves explicit Stop and idle Stop available for manual restart: %j", async (flags) => {
  h.scripts.current = [service({ lifecycle: "stopped" })];
  const view = render(
    <PreviewStartPanel
      serverId="host-1"
      workspaceId="workspace-1"
      onStarted={vi.fn()}
      {...flags}
    />,
  );
  expect(h.start).not.toHaveBeenCalled();
  if (flags.idleStopped) expect(view.getByText("Stopped after inactivity")).toBeTruthy();
  h.start.mockResolvedValue(service());
  fireEvent.click(view.getByTestId("preview-start-app"));
  await waitFor(() => expect(h.start).toHaveBeenCalledTimes(1));
});

it("waits for visibility and connection before consuming an automatic start", async () => {
  h.scripts.current = [service()];
  h.connected = false;
  h.start.mockResolvedValue(service());
  const consumed = vi.fn();
  const panel = (
    <PreviewStartPanel
      serverId="host-1"
      workspaceId="workspace-1"
      autoStart
      onAutoStartConsumed={consumed}
      onStarted={vi.fn()}
    />
  );
  const view = render(<RetainedPanelActivity active={false}>{panel}</RetainedPanelActivity>);
  expect(consumed).not.toHaveBeenCalled();
  h.connected = true;
  view.rerender(<RetainedPanelActivity active>{panel}</RetainedPanelActivity>);
  await waitFor(() => expect(h.start).toHaveBeenCalledTimes(1));
  view.rerender(<RetainedPanelActivity active={false}>{panel}</RetainedPanelActivity>);
  view.rerender(<RetainedPanelActivity active>{panel}</RetainedPanelActivity>);
  expect(h.start).toHaveBeenCalledTimes(1);
});

it("does not automatically start a per-client service or a service stopped by its idle timer", () => {
  for (const script of [service({ backendMode: "per-client" }), service({ idleStopped: true })]) {
    h.scripts.current = [script];
    const view = render(
      <PreviewStartPanel
        serverId="host-1"
        workspaceId="workspace-1"
        autoStart
        onStarted={vi.fn()}
      />,
    );
    expect(h.start).not.toHaveBeenCalled();
    view.unmount();
  }
});

it("offers an ambiguous picker without starting on selection, default or clear", async () => {
  h.scripts.current = [service({ scriptName: "site" }), service({ scriptName: "admin" })];
  h.start.mockResolvedValue(service());
  const view = render(
    <PreviewStartPanel serverId="host-1" workspaceId="workspace-1" autoStart onStarted={vi.fn()} />,
  );
  expect(view.getByText("Choose what to preview")).toBeTruthy();
  fireEvent.change(view.getByRole("combobox", { name: "Script" }), { target: { value: "admin" } });
  expect(h.start).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Make default script" }));
  expect(readPreviewDefaultScript("host-1", "project-1")).toBe("admin");
  expect(h.start).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole("button", { name: "Clear default script" }));
  expect(readPreviewDefaultScript("host-1", "project-1")).toBeUndefined();
  fireEvent.click(view.getByTestId("preview-start-app"));
  await waitFor(() =>
    expect(h.start).toHaveBeenCalledWith(expect.objectContaining({ scriptName: "admin" })),
  );
  expect(readPreviewDefaultScript("host-1", "project-1")).toBe("admin");
});

it("uses the device default and explains a removed default while falling back", () => {
  h.scripts.current = [service(), service({ scriptName: "admin" })];
  usePreviewDefaultScripts.getState().set(previewProjectKey("host-1", "project-1"), "admin");
  const view = render(
    <PreviewStartPanel serverId="host-1" workspaceId="workspace-1" onStarted={vi.fn()} />,
  );
  expect((view.getByRole("combobox", { name: "Script" }) as HTMLSelectElement).value).toBe("admin");
  h.scripts.current = [service()];
  view.rerender(
    <PreviewStartPanel serverId="host-1" workspaceId="workspace-1" onStarted={vi.fn()} />,
  );
  expect(view.getByText(/Your default script/).textContent).toContain("admin");
  expect((view.getByRole("combobox", { name: "Script" }) as HTMLSelectElement).value).toBe(
    "preview",
  );
});

it("Cancel invalidates only its attempt and an old failure cannot overwrite a retry", async () => {
  h.scripts.current = [service()];
  let rejectOld!: (error: Error) => void;
  h.start
    .mockImplementationOnce((input: { onStatus(status: string): void }) => {
      input.onStatus("Starting backend...");
      return new Promise((_resolve, reject) => {
        rejectOld = reject;
      });
    })
    .mockResolvedValueOnce(service());
  const onStarted = vi.fn();
  const view = render(
    <PreviewStartPanel serverId="host-1" workspaceId="workspace-1" onStarted={onStarted} />,
  );
  fireEvent.click(view.getByTestId("preview-start-app"));
  expect(view.getByTestId("preview-start-progress").textContent).toBe("Starting backend\u2026");
  const old = h.start.mock.calls[0]![0] as { isActive(): boolean };
  fireEvent.click(view.getByRole("button", { name: "Cancel starting preview" }));
  expect(old.isActive()).toBe(false);
  fireEvent.click(view.getByTestId("preview-start-app"));
  await waitFor(() => expect(onStarted).toHaveBeenCalledTimes(1));
  await act(async () => rejectOld(new Error("PREVIEW_START_FAILED: Old failure.")));
  expect(view.queryByRole("alert")).toBeNull();
});
