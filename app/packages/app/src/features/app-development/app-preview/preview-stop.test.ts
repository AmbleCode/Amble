import { describe, expect, it, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { PREVIEW_STOP_FAILED, runningPreviewServices, stopPreviewServices } from "./preview-stop";

function script(overrides: Partial<WorkspaceScriptPayload> = {}): WorkspaceScriptPayload {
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

function stoppedSnapshot(scriptName: string): WorkspaceScriptPayload {
  return script({ scriptName, lifecycle: "stopped", health: null, terminalId: null });
}

describe("runningPreviewServices", () => {
  it("keeps only running services", () => {
    const stopped = script({ scriptName: "web", lifecycle: "stopped" });
    const command = script({ scriptName: "migrate", type: "script" });
    const running = script({ scriptName: "frontend" });
    expect(runningPreviewServices([stopped, command, running])).toEqual([running]);
  });

  it("keeps a running service even without a synced terminal", () => {
    const noTerminal = script({ scriptName: "api", terminalId: null });
    expect(runningPreviewServices([noTerminal])).toEqual([noTerminal]);
  });
});

describe("stopPreviewServices", () => {
  it("stops every running service through the supervised stop lifecycle and reports the count", async () => {
    const stopWorkspaceScript = vi.fn(async (_workspaceId: string, scriptName: string) => ({
      error: null,
      script: stoppedSnapshot(scriptName),
    }));
    const count = await stopPreviewServices({
      client: { stopWorkspaceScript },
      workspaceId: "ws-1",
      scripts: [
        script({ scriptName: "frontend" }),
        script({ scriptName: "backend" }),
        script({ scriptName: "web", lifecycle: "stopped" }),
        script({ scriptName: "migrate", type: "script" }),
      ],
    });
    expect(count).toBe(2);
    expect(stopWorkspaceScript).toHaveBeenCalledTimes(2);
    expect(stopWorkspaceScript).toHaveBeenNthCalledWith(1, "ws-1", "frontend");
    expect(stopWorkspaceScript).toHaveBeenNthCalledWith(2, "ws-1", "backend");
  });

  it("does nothing when no service is running", async () => {
    const stopWorkspaceScript = vi.fn(async () => ({ error: null, script: null }));
    const count = await stopPreviewServices({
      client: { stopWorkspaceScript },
      workspaceId: "ws-1",
      scripts: [script({ lifecycle: "stopped" })],
    });
    expect(count).toBe(0);
    expect(stopWorkspaceScript).not.toHaveBeenCalled();
  });

  it("fails loudly when the host reports an error payload", async () => {
    const stopWorkspaceScript = vi.fn(async () => ({ error: "not running", script: null }));
    await expect(
      stopPreviewServices({
        client: { stopWorkspaceScript },
        workspaceId: "ws-1",
        scripts: [script()],
      }),
    ).rejects.toThrow(PREVIEW_STOP_FAILED);
  });

  it("fails loudly when the response is not a stopped snapshot", async () => {
    const stopWorkspaceScript = vi.fn(async () => ({ error: null, script: script() }));
    await expect(
      stopPreviewServices({
        client: { stopWorkspaceScript },
        workspaceId: "ws-1",
        scripts: [script()],
      }),
    ).rejects.toThrow(PREVIEW_STOP_FAILED);
  });

  it("fails loudly when the stop request rejects", async () => {
    const stopWorkspaceScript = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(
      stopPreviewServices({
        client: { stopWorkspaceScript },
        workspaceId: "ws-1",
        scripts: [script()],
      }),
    ).rejects.toThrow(PREVIEW_STOP_FAILED);
  });

  it("touches only the services in the supplied workspace scripts", async () => {
    const stopWorkspaceScript = vi.fn(async (_workspaceId: string, scriptName: string) => ({
      error: null,
      script: stoppedSnapshot(scriptName),
    }));
    await stopPreviewServices({
      client: { stopWorkspaceScript },
      workspaceId: "ws-this",
      scripts: [script({ scriptName: "frontend" })],
    });
    expect(stopWorkspaceScript).toHaveBeenCalledWith("ws-this", "frontend");
  });
});
