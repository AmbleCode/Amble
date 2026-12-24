/** @vitest-environment jsdom */
import React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { PreviewStopButton } from "./stop-button";

const h = vi.hoisted(() => ({
  pane: { current: { workspace: { serverId: "host-1", workspaceId: "workspace-1" } } },
  scripts: { current: [] as WorkspaceScriptPayload[] },
  stopWorkspaceScript: vi.fn(),
  keepWorkspaceScriptRunning: vi.fn(),
  show: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/panels/pane-context", () => ({
  usePaneContext: () => ({ workspace: h.pane.current }),
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHostRuntimeClient: () => ({
    stopWorkspaceScript: h.stopWorkspaceScript,
    keepWorkspaceScriptRunning: h.keepWorkspaceScriptRunning,
  }),
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({ scripts: h.scripts.current }),
}));
vi.mock("@/contexts/toast-context", () => {
  const toastMock = {
    useToast: () => ({ show: h.show, error: h.error }),
  };
  return { ...toastMock, useOptionalToast: toastMock.useToast };
});
vi.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: React.PropsWithChildren) => children,
  TooltipTrigger: ({ children }: React.PropsWithChildren) => children,
  TooltipContent: () => null,
}));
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

function stoppedService(scriptName: string): WorkspaceScriptPayload {
  return service({ scriptName, lifecycle: "stopped", health: null, terminalId: null });
}

beforeEach(() => {
  h.pane.current = { workspace: { serverId: "host-1", workspaceId: "workspace-1" } };
  h.scripts.current = [];
  h.stopWorkspaceScript
    .mockReset()
    .mockImplementation(async (_workspaceId: string, scriptName: string) => ({
      error: null,
      script: stoppedService(scriptName),
    }));
  h.show.mockReset();
  h.error.mockReset();
  h.keepWorkspaceScriptRunning
    .mockReset()
    .mockImplementation(async (_workspaceId: string, scriptName: string) => ({
      error: null,
      script: service({ scriptName }),
    }));
});
afterEach(cleanup);

describe("PreviewStopButton", () => {
  it("stops only the service selected by a chat link", async () => {
    h.scripts.current = [service({ scriptName: "preview" }), service({ scriptName: "docs" })];
    const view = render(<PreviewStopButton scriptName="docs" />);
    fireEvent.click(view.getByTestId("studio-stop-preview"));
    await waitFor(() => expect(h.stopWorkspaceScript).toHaveBeenCalledWith("workspace-1", "docs"));
    expect(h.stopWorkspaceScript).toHaveBeenCalledOnce();
  });
  it("offers Keep running before idle expiry without stopping the service", async () => {
    h.scripts.current = [service({ idleDeadlineAt: Date.now() + 20_000 })];
    const view = render(<PreviewStopButton />);
    expect(view.getByText(/App stops in/)).toBeTruthy();
    fireEvent.click(view.getByText("Keep running"));
    await waitFor(() =>
      expect(h.keepWorkspaceScriptRunning).toHaveBeenCalledWith("workspace-1", "preview"),
    );
    expect(h.stopWorkspaceScript).not.toHaveBeenCalled();
  });
  it("reports an automatic stop failure and permits an explicit retry", async () => {
    h.scripts.current = [service({ idleDeadlineAt: Date.now() - 1000, idleStopFailed: true })];
    const view = render(<PreviewStopButton />);
    expect(view.getByText("Automatic stop failed. Stop the app or keep it running.")).toBeTruthy();
    fireEvent.click(view.getByText("Keep running"));
    await waitFor(() => expect(h.keepWorkspaceScriptRunning).toHaveBeenCalledTimes(1));
    expect(h.stopWorkspaceScript).not.toHaveBeenCalled();
  });
  it("stays disabled when nothing is running", () => {
    h.scripts.current = [service({ lifecycle: "stopped" })];
    const view = render(<PreviewStopButton />);
    expect((view.getByTestId("studio-stop-preview") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(view.getByTestId("studio-stop-preview"));
    expect(h.stopWorkspaceScript).not.toHaveBeenCalled();
  });

  it("stops the running preview service through the supervised stop lifecycle", async () => {
    h.scripts.current = [service({ scriptName: "preview" })];
    const view = render(<PreviewStopButton />);
    const button = view.getByTestId("studio-stop-preview") as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe("Stop app");
    fireEvent.click(button);
    await waitFor(() =>
      expect(h.stopWorkspaceScript).toHaveBeenCalledWith("workspace-1", "preview"),
    );
    await waitFor(() => expect(h.show).toHaveBeenCalledWith("App stopped."));
  });

  it("stops the companion service as well and leaves other commands alone", async () => {
    h.scripts.current = [
      service({ scriptName: "frontend" }),
      service({ scriptName: "backend" }),
      service({ scriptName: "migrate", type: "script" }),
    ];
    const view = render(<PreviewStopButton />);
    fireEvent.click(view.getByTestId("studio-stop-preview"));
    await waitFor(() => expect(h.stopWorkspaceScript).toHaveBeenCalledTimes(2));
    expect(h.stopWorkspaceScript).toHaveBeenNthCalledWith(1, "workspace-1", "frontend");
    expect(h.stopWorkspaceScript).toHaveBeenNthCalledWith(2, "workspace-1", "backend");
  });

  it("shows a stopping state until the host confirms, and ignores a second press", async () => {
    h.scripts.current = [service()];
    const onStopped = vi.fn();
    let resolveStop!: (value: { error: null; script: WorkspaceScriptPayload }) => void;
    h.stopWorkspaceScript.mockImplementationOnce(
      () => new Promise((resolve) => (resolveStop = resolve)),
    );
    const view = render(<PreviewStopButton onStopped={onStopped} />);
    const button = view.getByTestId("studio-stop-preview") as HTMLButtonElement;
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    expect(view.getByText("Stopping app...")).toBeTruthy();
    expect(h.stopWorkspaceScript).toHaveBeenCalledTimes(1);
    expect(h.show).not.toHaveBeenCalled();
    expect(onStopped).not.toHaveBeenCalled();
    await act(async () => {
      resolveStop({ error: null, script: stoppedService("preview") });
    });
    await waitFor(() => expect(h.show).toHaveBeenCalledWith("App stopped."));
    expect(onStopped).toHaveBeenCalledOnce();
  });

  it("surfaces a failed stop instead of a silent no-op", async () => {
    h.scripts.current = [service()];
    h.stopWorkspaceScript.mockResolvedValueOnce({ error: "not running", script: null });
    const view = render(<PreviewStopButton />);
    fireEvent.click(view.getByTestId("studio-stop-preview"));
    await waitFor(() => expect(h.error).toHaveBeenCalledTimes(1));
    expect(h.error.mock.calls[0]?.[0]).toContain("PREVIEW_STOP_FAILED");
    expect(h.show).not.toHaveBeenCalled();
  });

  it("surfaces a rejected stop request", async () => {
    h.scripts.current = [service()];
    h.stopWorkspaceScript.mockRejectedValueOnce(new Error("host offline"));
    const view = render(<PreviewStopButton />);
    fireEvent.click(view.getByTestId("studio-stop-preview"));
    await waitFor(() => expect(h.error).toHaveBeenCalled());
  });

  it("keeps confirmed stop feedback truthful if the local preview transition fails", async () => {
    h.scripts.current = [service()];
    const view = render(
      <PreviewStopButton
        onStopped={() => {
          throw new Error("local tab changed");
        }}
      />,
    );
    fireEvent.click(view.getByTestId("studio-stop-preview"));
    await waitFor(() => expect(h.show).toHaveBeenCalledWith("App stopped."));
    expect(h.error.mock.calls[0]?.[0]).toContain("preview did not update");
  });

  it("does not report an old scope's stop after the preview changed", async () => {
    h.scripts.current = [service({ scriptName: "preview" })];
    let resolveStop!: (value: { error: null; script: WorkspaceScriptPayload }) => void;
    h.stopWorkspaceScript.mockImplementationOnce(
      () => new Promise((resolve) => (resolveStop = resolve)),
    );
    const view = render(<PreviewStopButton />);
    fireEvent.click(view.getByTestId("studio-stop-preview"));
    await waitFor(() => expect(h.stopWorkspaceScript).toHaveBeenCalledTimes(1));

    h.pane.current = { workspace: { serverId: "host-1", workspaceId: "workspace-2" } };
    h.scripts.current = [service({ scriptName: "other" })];
    view.rerender(<PreviewStopButton />);

    await act(async () => {
      resolveStop({ error: null, script: stoppedService("preview") });
    });
    expect(h.show).not.toHaveBeenCalled();
    expect(h.error).not.toHaveBeenCalled();
  });
});
