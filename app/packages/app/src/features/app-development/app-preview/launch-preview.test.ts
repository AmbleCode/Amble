import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { launchWorkspacePreview } from "./launch-preview";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  open: vi.fn(),
  revealTerminal: vi.fn(),
  starting: vi.fn(),
}));

vi.mock("./startup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./startup")>()),
  startProjectPreview: mocks.start,
}));

vi.mock("./open-preview", () => ({
  openStudioPreview: mocks.open,
}));
vi.mock("./terminal-placement", () => ({ revealPreviewTerminal: mocks.revealTerminal }));
vi.mock("./starting-preview", () => ({ openStartingStudioPreview: mocks.starting }));

const STOPPED_SCRIPT: WorkspaceScriptPayload = {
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

const RUNNING_SCRIPT: WorkspaceScriptPayload = {
  ...STOPPED_SCRIPT,
  lifecycle: "running",
  health: "healthy",
};

const PER_CLIENT_SCRIPT: WorkspaceScriptPayload = {
  ...STOPPED_SCRIPT,
  backendMode: "per-client",
};

function input(scripts: readonly WorkspaceScriptPayload[]) {
  return {
    client: {} as never,
    serverId: "server-a",
    workspaceId: "ws_1",
    workspaceKey: "server-a:ws_1",
    scripts,
    activeConnection: null,
    isCompact: false,
    isLocalStudioHost: true,
    alwaysNew: true,
    isActive: () => true,
  };
}

describe("launchWorkspacePreview", () => {
  beforeEach(() => {
    mocks.start.mockReset();
    mocks.open.mockReset();
    mocks.revealTerminal.mockReset();
    mocks.starting.mockReset();
  });

  it("rejects with the actionable no-service error instead of no-op", async () => {
    await expect(launchWorkspacePreview(input([]))).rejects.toThrow("PREVIEW_NO_SERVICE");
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it("starts the selected service and opens the Studio panel through the shared path", async () => {
    mocks.start.mockResolvedValue(RUNNING_SCRIPT);
    mocks.open.mockResolvedValue(undefined);

    await launchWorkspacePreview(input([STOPPED_SCRIPT]));

    expect(mocks.start).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "ws_1", scriptName: "preview" }),
    );
    expect(mocks.open).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceKey: "server-a:ws_1",
        url: "http://localhost:5173",
        alwaysNew: true,
        replaceExisting: true,
        remoteTarget: { serverId: "server-a", workspaceId: "ws_1", scriptName: "preview" },
      }),
    );
  });

  it("opens the private viewer without starting the shared service for a per-client project", async () => {
    mocks.open.mockResolvedValue(undefined);

    await launchWorkspacePreview({
      ...input([PER_CLIENT_SCRIPT]),
      perClientInstancesSupported: true,
    });

    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.open).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceKey: "server-a:ws_1",
        remoteTarget: { serverId: "server-a", workspaceId: "ws_1", scriptName: "preview" },
      }),
    );
  });

  it("refuses a per-client project when the host lacks instance support", async () => {
    await expect(launchWorkspacePreview(input([PER_CLIENT_SCRIPT]))).rejects.toThrow(
      "PREVIEW_INSTANCE_UNSUPPORTED",
    );
    expect(mocks.start).not.toHaveBeenCalled();
    expect(mocks.open).not.toHaveBeenCalled();
  });
});

it("opens a loading preview before startup resolves, then fills that same tab", async () => {
  const opening = { complete: vi.fn(), dispose: vi.fn() };
  mocks.starting.mockReturnValueOnce(opening);
  let finish!: (script: WorkspaceScriptPayload) => void;
  mocks.start.mockReturnValueOnce(
    new Promise<WorkspaceScriptPayload>((resolve) => {
      finish = resolve;
    }),
  );
  const launch = launchWorkspacePreview(input([STOPPED_SCRIPT]));
  expect(mocks.starting).toHaveBeenCalledWith(
    expect.objectContaining({ serviceScriptName: "preview", isCompact: false }),
  );
  expect(opening.complete).not.toHaveBeenCalled();
  mocks.open.mockClear();
  finish(RUNNING_SCRIPT);
  await launch;
  expect(opening.complete).toHaveBeenCalledWith(
    expect.objectContaining({ url: "http://localhost:5173" }),
  );
  expect(opening.dispose).toHaveBeenCalledOnce();
  expect(mocks.open).not.toHaveBeenCalled();
});

it("clears the loading preview when startup fails", async () => {
  const opening = { complete: vi.fn(), dispose: vi.fn() };
  mocks.starting.mockReturnValueOnce(opening);
  mocks.start.mockRejectedValueOnce(new Error("PREVIEW_START_FAILED"));
  await expect(launchWorkspacePreview(input([STOPPED_SCRIPT]))).rejects.toThrow(
    "PREVIEW_START_FAILED",
  );
  expect(opening.complete).not.toHaveBeenCalled();
  expect(opening.dispose).toHaveBeenCalledOnce();
});

it("starts the selected device default rather than the conventional preview service", async () => {
  mocks.start.mockReset();
  mocks.open.mockReset();
  mocks.start.mockResolvedValue({ ...RUNNING_SCRIPT, scriptName: "admin" });
  await launchWorkspacePreview({
    ...input([STOPPED_SCRIPT, { ...STOPPED_SCRIPT, scriptName: "admin" }]),
    preferredScriptName: "admin",
  });
  expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ scriptName: "admin" }));
  expect(mocks.open).toHaveBeenCalledWith(
    expect.objectContaining({
      remoteTarget: { serverId: "server-a", workspaceId: "ws_1", scriptName: "admin" },
    }),
  );
});

it("quick access falls back to the conventional service when the saved name vanished", async () => {
  mocks.start.mockReset();
  mocks.open.mockReset();
  mocks.start.mockResolvedValue(RUNNING_SCRIPT);
  await launchWorkspacePreview({ ...input([STOPPED_SCRIPT]), preferredScriptName: "removed" });
  expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ scriptName: "preview" }));
  expect(mocks.open).toHaveBeenCalledWith(
    expect.objectContaining({ remoteTarget: expect.objectContaining({ scriptName: "preview" }) }),
  );
});

it("keeps a preferred per-client service on the authorized private viewer path", async () => {
  mocks.start.mockReset();
  mocks.open.mockReset();
  await launchWorkspacePreview({
    ...input([STOPPED_SCRIPT, { ...PER_CLIENT_SCRIPT, scriptName: "admin" }]),
    preferredScriptName: "admin",
    perClientInstancesSupported: true,
  });
  expect(mocks.start).not.toHaveBeenCalled();
  expect(mocks.open).toHaveBeenLastCalledWith(
    expect.objectContaining({ remoteTarget: expect.objectContaining({ scriptName: "admin" }) }),
  );
});
