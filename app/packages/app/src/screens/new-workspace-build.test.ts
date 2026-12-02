import { describe, expect, it, vi } from "vitest";
import { runBuildWorkspace } from "./new-workspace-build";
import type { AgentAttachment, WorkspaceScriptPayload } from "@getpaseo/protocol/messages";

const SERVICE: WorkspaceScriptPayload = {
  scriptName: "preview",
  type: "service",
  hostname: "preview.localhost",
  port: 5173,
  localProxyUrl: "http://localhost:5173",
  publicProxyUrl: null,
  proxyUrl: null,
  lifecycle: "stopped",
  health: null,
  exitCode: null,
  terminalId: null,
};

function deps(overrides: Partial<Parameters<typeof runBuildWorkspace>[0]> = {}) {
  const ensureWorkspace = vi.fn(
    async (_input: {
      cwd: string;
      prompt: string;
      attachments: AgentAttachment[];
      withInitialAgent: boolean;
    }) => ({ id: "ws_1" }),
  );
  const listWorkspaceScripts = vi.fn(async () => [SERVICE]);
  const launchPreview = vi.fn(async () => undefined);
  const navigate = vi.fn();
  const input = {
    serverId: "server-a",
    sourceDirectory: "/repo/app",
    ensureWorkspace,
    listWorkspaceScripts,
    launchPreview,
    navigate,
    ...overrides,
  };
  return { input, ensureWorkspace, listWorkspaceScripts, launchPreview, navigate };
}

describe("runBuildWorkspace", () => {
  it("creates the workspace without an agent, opens the preview, and navigates", async () => {
    const { input, ensureWorkspace, listWorkspaceScripts, launchPreview, navigate } = deps();

    const outcome = await runBuildWorkspace(input);

    expect(ensureWorkspace).toHaveBeenCalledWith({
      cwd: "/repo/app",
      prompt: "",
      attachments: [],
      withInitialAgent: false,
    });
    // The whole point of the entry: no agent session and no prompt exist here.
    expect(ensureWorkspace.mock.calls[0]?.[0]?.withInitialAgent).toBe(false);
    expect(listWorkspaceScripts).toHaveBeenCalledWith("ws_1");
    expect(launchPreview).toHaveBeenCalledWith({ workspaceId: "ws_1", scripts: [SERVICE] });
    expect(navigate).toHaveBeenCalledWith("server-a", "ws_1");
    expect(outcome).toEqual({ workspaceId: "ws_1" });
  });

  it("rejects without a project before creating anything", async () => {
    const { input, ensureWorkspace } = deps({ sourceDirectory: null });

    await expect(runBuildWorkspace(input)).rejects.toThrow("PREVIEW_PROJECT_REQUIRED");
    expect(ensureWorkspace).not.toHaveBeenCalled();
  });

  it("does not navigate when the preview service is unavailable", async () => {
    const launchPreview = vi.fn(async () => {
      throw new Error("PREVIEW_NO_SERVICE: No app preview service is running for this workspace.");
    });
    const { input, navigate } = deps({ launchPreview });

    await expect(runBuildWorkspace(input)).rejects.toThrow("PREVIEW_NO_SERVICE");
    expect(navigate).not.toHaveBeenCalled();
  });
});
