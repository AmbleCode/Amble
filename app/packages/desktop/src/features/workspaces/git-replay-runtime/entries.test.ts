import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  DesktopReplayRuntime,
  ServerReplayFacade,
  ServerDaemonWorkerFacade,
} from "./public-contracts.js";
import type { ReplayParentNodeFacts } from "./parent-node.js";
import type { createPackagedReplayRuntime } from "./packaged-adapters.js";

const mocks = vi.hoisted(() => ({
  load: vi.fn<() => Promise<ServerReplayFacade>>(),
  loadWorker: vi.fn<() => Promise<ServerDaemonWorkerFacade>>(),
  create: vi.fn<typeof createPackagedReplayRuntime>(),
  facts: vi.fn<() => ReplayParentNodeFacts>(),
  run: vi.fn<ServerDaemonWorkerFacade["runDaemonWorker"]>(),
  dispose: vi.fn<DesktopReplayRuntime["dispose"]>(),
  trusted: vi.fn<DesktopReplayRuntime["trustedRuntime"]>(),
}));
vi.mock("./public-contracts.js", () => ({
  loadServerReplayFacade: mocks.load,
  loadServerDaemonWorkerFacade: mocks.loadWorker,
}));
vi.mock("./packaged-adapters.js", () => ({ createPackagedReplayRuntime: mocks.create }));
vi.mock("./parent-node.js", async (original) => ({
  ...(await original<typeof import("./parent-node.js")>()),
  currentReplayParentNodeFacts: mocks.facts,
}));

import { runDesktopReplayDaemonWorker } from "./daemon-worker-entry.js";
import { runReplayProbeEntry } from "./probe-entry.js";

function ordinaryFacts(): ReplayParentNodeFacts {
  return {
    execPath: process.execPath,
    platform: process.platform,
    nodeVersion: process.versions.node,
    electronVersion: process.versions.electron,
    processType: Reflect.get(process, "type"),
    runAsNode: process.env.ELECTRON_RUN_AS_NODE,
    execArgv: [...process.execArgv],
  };
}
function admittedFacts() {
  mocks.facts.mockReturnValue({
    ...ordinaryFacts(),
    nodeVersion: "24.20.0",
    electronVersion: "44.2.0",
    processType: undefined,
    runAsNode: "1",
    execArgv: [],
  });
}
const runtime: DesktopReplayRuntime = { trustedRuntime: mocks.trusted, dispose: mocks.dispose };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.facts.mockImplementation(ordinaryFacts);
  mocks.load.mockResolvedValue({
    replayRuntimeIdentity: vi.fn(),
    replayArtifactHash: vi.fn(),
    projectJobHelperPath: vi.fn(),
    ensurePrivateDirectory: vi.fn(),
    createExternalCommandProcessEnv: vi.fn(),
    buildSelfNodeCommand: vi.fn(),
    spawnOwnedPipedProcess: vi.fn(),
  });
  mocks.loadWorker.mockResolvedValue({ runDaemonWorker: mocks.run });
  mocks.run.mockResolvedValue(undefined);
  mocks.dispose.mockResolvedValue(undefined);
  mocks.create.mockReturnValue(runtime);
});

describe("fixed desktop replay entries", () => {
  it("imports inertly without constructing/launching a worker or probe", () => {
    expect(mocks.load).not.toHaveBeenCalled();
    expect(mocks.loadWorker).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("refuses ordinary Node before public provider lookup", async () => {
    expect(process.versions.electron).toBeUndefined();
    await expect(runDesktopReplayDaemonWorker()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
    await expect(runReplayProbeEntry()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
    expect(mocks.load).not.toHaveBeenCalled();
    expect(mocks.loadWorker).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("passes the one lazy runtime to the actual worker port without probing or per-entry shutdown", async () => {
    admittedFacts();
    await runDesktopReplayDaemonWorker();
    expect(mocks.run).toHaveBeenCalledExactlyOnceWith({ gitReplayRuntime: runtime });
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.create.mock.calls[0]![1].signal.aborted).toBe(false);
    expect(mocks.trusted).not.toHaveBeenCalled();
    expect(mocks.dispose).not.toHaveBeenCalled();
  });
  it("does not construct a runtime if the public worker loader fails", async () => {
    admittedFacts();
    mocks.loadWorker.mockRejectedValue(new Error("GIT_TOOLS_EDITOR_UNAVAILABLE"));
    await expect(runDesktopReplayDaemonWorker()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.run).not.toHaveBeenCalled();
  });
  it("aborts and drains runtime disposal on worker startup failure before reporting it", async () => {
    admittedFacts();
    const failure = new Error("worker startup failed");
    mocks.run.mockRejectedValue(failure);
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let finish!: () => void;
    mocks.dispose.mockImplementation(async () => {
      entered();
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    let reported = false;
    const outcome = runDesktopReplayDaemonWorker().catch((error: unknown) => {
      reported = true;
      return error;
    });
    await started;
    expect(mocks.create.mock.calls[0]![1].signal.aborted).toBe(true);
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
    expect(reported).toBe(false);
    finish();
    expect(await outcome).toBe(failure);
  });
});
