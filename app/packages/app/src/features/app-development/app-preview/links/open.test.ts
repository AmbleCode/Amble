import { describe, expect, it, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { openLocalWebPreview } from "./open";

const service: WorkspaceScriptPayload = {
  scriptName: "docs",
  type: "service",
  hostname: "docs.localhost",
  port: 3000,
  localProxyUrl: null,
  proxyUrl: null,
  lifecycle: "running",
  health: "healthy",
  exitCode: null,
  terminalId: null,
};
function setup() {
  const input = {
    url: new URL("http://localhost:3000/docs/guide.html?theme=dark#setup"),
    serverId: "mac",
    workspaceId: "project",
    workspaceKey: "mac:project",
    isCompact: true,
    isLocalHost: false,
    isActive: () => true,
  };
  const ports = {
    listWorkspaceScripts: vi.fn(async () => ({
      workspaceId: "project",
      scripts: [service],
      error: null as string | null,
    })),
    open: vi.fn(),
  };
  return { input, ports };
}

describe("opening local links in App Preview", () => {
  it("resolves a remote workspace service and carries only its identity and page path", async () => {
    const { input, ports } = setup();
    await openLocalWebPreview(input, ports);
    expect(ports.listWorkspaceScripts).toHaveBeenCalledWith("project");
    expect(ports.open).toHaveBeenCalledWith({
      workspaceKey: "mac:project",
      isCompact: true,
      url: "about:blank",
      serviceScriptName: "docs",
      remoteTarget: {
        serverId: "mac",
        workspaceId: "project",
        scriptName: "docs",
        initialPath: "/docs/guide.html?theme=dark#setup",
      },
    });
  });
  it("opens a local-owner URL directly in Studio without service discovery", async () => {
    const { input, ports } = setup();
    await openLocalWebPreview({ ...input, isLocalHost: true }, ports);
    expect(ports.listWorkspaceScripts).not.toHaveBeenCalled();
    expect(ports.open).toHaveBeenCalledWith({
      workspaceKey: "mac:project",
      isCompact: true,
      url: input.url.href,
      serviceScriptName: null,
    });
  });
  it("does not forward an unknown remote port or start a stopped service", async () => {
    const { input, ports } = setup();
    await expect(
      openLocalWebPreview({ ...input, url: new URL("http://localhost:9999/admin") }, ports),
    ).rejects.toThrow("PREVIEW_NO_SERVICE");
    ports.listWorkspaceScripts.mockResolvedValue({
      workspaceId: "project",
      scripts: [{ ...service, lifecycle: "stopped" }],
      error: null,
    });
    await expect(openLocalWebPreview(input, ports)).rejects.toThrow("PREVIEW_APP_STOPPED");
    expect(ports.open).not.toHaveBeenCalled();
  });
  it("drops a delayed reply after the selected workspace changes", async () => {
    const { input, ports } = setup();
    let active = true;
    ports.listWorkspaceScripts.mockImplementation(async () => {
      active = false;
      return { workspaceId: "project", scripts: [service], error: null };
    });
    await openLocalWebPreview({ ...input, isActive: () => active }, ports);
    expect(ports.open).not.toHaveBeenCalled();
  });
  it("refuses denied and wrong-workspace replies", async () => {
    const { input, ports } = setup();
    ports.listWorkspaceScripts.mockResolvedValue({
      workspaceId: "other",
      scripts: [service],
      error: null,
    });
    await expect(openLocalWebPreview(input, ports)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    ports.listWorkspaceScripts.mockResolvedValue({
      workspaceId: "project",
      scripts: [service],
      error: "denied",
    });
    await expect(openLocalWebPreview(input, ports)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(ports.open).not.toHaveBeenCalled();
  });
  it.each([
    "http://user:secret@localhost:3000/",
    "http://localhost:3000//elsewhere",
    "https://localhost:3000/docs",
  ])("does not reinterpret unsupported remote URLs: %s", async (url) => {
    const { input, ports } = setup();
    await expect(openLocalWebPreview({ ...input, url: new URL(url) }, ports)).rejects.toThrow(
      "PREVIEW_URL_UNAVAILABLE",
    );
    expect(ports.open).not.toHaveBeenCalled();
  });
});
