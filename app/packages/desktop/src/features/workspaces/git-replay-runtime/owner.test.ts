import path from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  DesktopReplayRuntimeOwner,
  type DesktopReplayRuntimeCandidate,
  type DesktopReplayRuntimePorts,
  type DesktopReplayProbeReceipt,
} from "./index.js";

const digest = "a".repeat(64);
function fixture() {
  const root = path.resolve("synthetic-package");
  const file = (name: string) => ({ path: path.join(root, name), sha256: digest });
  const candidate: DesktopReplayRuntimeCandidate = {
    kind: "electron",
    executable: file("Amble.exe"),
    runner: file("runner.js"),
    entry: { ...file("app.asar/editor.js"), archive: file("app.asar") },
    jobHelper: file("ProjectJobHost.exe"),
    fuseRunAsNode: "enabled",
  };
  // Fixture identity only. Production injects the host public serializer.
  const identity = (value: DesktopReplayRuntimeCandidate) =>
    createHash("sha256")
      .update(
        JSON.stringify([
          value.kind,
          value.executable,
          value.entry,
          value.runner,
          value.jobHelper,
          value.fuseRunAsNode,
        ]),
      )
      .digest("hex");
  const controller = new AbortController();
  const ports: DesktopReplayRuntimePorts = {
    signal: controller.signal,
    platform: "win32",
    capture: vi.fn(async () => structuredClone(candidate)),
    identity,
    verify: vi.fn(async () => true),
    verifyArchiveEntry: vi.fn(async () => true),
    probe: vi.fn(async (value, boundIdentity) => ({
      identity: boundIdentity,
      execPath: value.executable.path,
      nodeMode: true,
      stopped: true,
    })),
  };
  return { candidate, ports, controller, owner: new DesktopReplayRuntimeOwner(ports) };
}

describe("desktop replay runtime owner", () => {
  it("qualifies once, rechecks settled requests and returns isolated descriptors", async () => {
    const { owner, ports } = fixture();
    const first = await owner.readiness();
    expect(first.qualification.identity).toBe(ports.identity(first));
    first.entry.sha256 = "b".repeat(64);
    expect((await owner.readiness()).entry.sha256).toBe(digest);
    expect(ports.probe).toHaveBeenCalledTimes(1);
    expect(ports.verify).toHaveBeenCalledTimes(3);
    expect(ports.verifyArchiveEntry).toHaveBeenCalledTimes(3);
    await owner.dispose();
  });

  it.each(["disabled", "unknown"] as const)("refuses %s fuse before any launch", async (state) => {
    const { owner, ports, candidate } = fixture();
    candidate.fuseRunAsNode = state;
    await expect(owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
    expect(ports.probe).not.toHaveBeenCalled();
    await owner.dispose();
  });

  it.each(["darwin", "linux"] as const)(
    "refuses a job helper on %s before probe",
    async (platform) => {
      const { owner, ports } = fixture();
      ports.platform = platform;
      await expect(owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
      expect(ports.verify).not.toHaveBeenCalled();
      expect(ports.probe).not.toHaveBeenCalled();
      await owner.dispose();
    },
  );

  it.each(["runner", "jobHelper", "archive", "escape", "hash", "loader"])(
    "refuses invalid %s before launch",
    async (variant) => {
      const { owner, ports, candidate } = fixture();
      if (variant === "runner") Object.assign(candidate, { runner: undefined });
      if (variant === "jobHelper") delete candidate.jobHelper;
      if (variant === "archive") candidate.entry.archive!.sha256 = "unknown";
      if (variant === "escape") candidate.entry.path = path.resolve("outside.js");
      if (variant === "hash") candidate.executable.sha256 = "unknown";
      if (variant === "loader") Object.assign(candidate, { loader: undefined });
      await expect(owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
      expect(ports.probe).not.toHaveBeenCalled();
      await owner.dispose();
    },
  );

  it.each(["verify", "verifyArchiveEntry"] as const)(
    "refuses failed %s before launch",
    async (port) => {
      const { owner, ports } = fixture();
      ports[port] = vi.fn(async () => false);
      await expect(owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
      expect(ports.probe).not.toHaveBeenCalled();
      await owner.dispose();
    },
  );

  it.each(["identity", "execPath", "nodeMode", "stopped"] as const)(
    "refuses unqualified probe %s",
    async (field) => {
      const { owner, ports } = fixture();
      const probe = ports.probe;
      ports.probe = async (...args) => {
        const receipt = await probe(...args);
        return { ...receipt, [field]: typeof receipt[field] === "boolean" ? false : "wrong" };
      };
      await expect(owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
      await owner.dispose();
    },
  );

  it("rejects artifact replacement during the probe and after qualification", async () => {
    const { owner, ports, candidate } = fixture();
    const probe = ports.probe;
    ports.probe = async (...args) => {
      const result = await probe(...args);
      candidate.runner.sha256 = "b".repeat(64);
      return result;
    };
    await expect(owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
    await owner.dispose();

    const second = fixture();
    await second.owner.readiness();
    second.candidate.entry.sha256 = "c".repeat(64);
    await expect(second.owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
    expect(second.ports.probe).toHaveBeenCalledTimes(1);
    await second.owner.dispose();
  });

  it("revokes cached qualification when fuse verification fails", async () => {
    const { owner, ports } = fixture();
    await owner.readiness();
    ports.verify = vi.fn(async () => false);
    await expect(owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
    expect(ports.probe).toHaveBeenCalledTimes(1);
    await owner.dispose();
  });

  it("coalesces pending requests and drains aborted probe work before disposal", async () => {
    const { owner, ports, controller } = fixture();
    let finish!: (value: DesktopReplayProbeReceipt) => void;
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let probeSignal: AbortSignal | undefined;
    ports.probe = vi.fn(async (_candidate, _identity, signal) => {
      probeSignal = signal;
      entered();
      return new Promise<DesktopReplayProbeReceipt>((resolve) => {
        finish = resolve;
      });
    });
    const results = Promise.allSettled([owner.readiness(), owner.readiness()]);
    await started;
    controller.abort();
    let disposed = false;
    const disposal = owner.dispose().then(() => {
      disposed = true;

      return undefined;
    });
    await Promise.resolve();
    expect(disposed).toBe(false);
    expect(probeSignal?.aborted).toBe(true);
    finish({ identity: digest, execPath: "wrong", nodeMode: true, stopped: true });
    expect((await results).every((result) => result.status === "rejected")).toBe(true);
    await disposal;
    expect(ports.probe).toHaveBeenCalledTimes(1);
    await expect(owner.readiness()).rejects.toThrow("GIT_TOOLS_EDITOR_UNAVAILABLE");
  });
});
