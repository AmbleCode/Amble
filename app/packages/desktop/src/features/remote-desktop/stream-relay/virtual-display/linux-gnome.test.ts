import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcess } from "node:child_process";
import { describe, expect, test, vi } from "vitest";
import { createLinuxGnomeVirtualDisplay } from "./linux-gnome.js";

vi.mock("electron-log/main", () => ({ default: { warn: vi.fn() } }));
const inputReadiness = vi.hoisted(() => ({ current: null as null | (() => boolean) }));
vi.mock("./linux-portal-input.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./linux-portal-input.js")>();
  return {
    ...actual,
    createPortalInputSink: (options: Parameters<typeof actual.createPortalInputSink>[0]) => {
      inputReadiness.current = options.isReady;
      return actual.createPortalInputSink(options);
    },
  };
});

function child(status: string, eisStatus?: string, exitOnStdinClose = true) {
  const process = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stdio: [] as unknown[],
    exitCode: null as number | null,
    signalCode: null as string | null,
    killed: false,
    kill: vi.fn(() => true),
  });
  const frames = new PassThrough();
  const input = new PassThrough();
  const eis = new PassThrough();
  process.stdio = [process.stdin, process.stdout, new PassThrough(), frames, input, eis];
  queueMicrotask(() => {
    if (status) process.stdout.write(`${status}\n`);
    if (eisStatus) eis.write(`${eisStatus}\n`);
  });
  if (exitOnStdinClose)
    process.stdin.on("finish", () => {
      process.exitCode = 0;
      process.emit("exit", 0);
    });
  return process;
}

function videoFrame(width = 1920, height = 1080): Buffer {
  const size = width * height * 4;
  const frame = Buffer.alloc(20 + size);
  frame.write("LVR1", 0, "ascii");
  frame.writeUInt16LE(width, 4);
  frame.writeUInt16LE(height, 6);
  frame.writeUInt32LE(width * 4, 8);
  frame.writeUInt32LE(size, 12);
  frame.writeUInt32LE(1, 16);
  return frame;
}

describe("GNOME portal owner", () => {
  test("passes the requested source type to the portal helper, defaulting to virtual", async () => {
    for (const sourceType of [undefined, "virtual", "monitor"] as const) {
      const spawnPortal = vi.fn(() => {
        throw new Error("stop");
      });
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        ...(sourceType ? { sourceType } : {}),
        spawnPortal: spawnPortal as never,
      });
      await expect(owner.create({ kind: "automatic" })).rejects.toThrow("PORTAL_CREATE_FAILED");
      expect(spawnPortal).toHaveBeenCalledWith(
        "python3",
        expect.stringContaining("linux-gnome-portal.py"),
        "run",
        sourceType ?? "virtual",
      );
      await owner.close();
    }
  });

  test("20-second consent does not consume the later 15-second media deadline", async () => {
    vi.useFakeTimers();
    try {
      const run = child("");
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        spawnPortal: () => run as unknown as ChildProcess,
      });
      const opened = owner.create({ kind: "automatic" });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(run.exitCode).toBeNull();
      expect(run.kill).not.toHaveBeenCalled();
      expect(owner.current()).toBeNull();
      run.stdout.write("portal-bridges-started\n");
      (run.stdio[5] as PassThrough).write("EIS_READY\n");
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(14_000);
      (run.stdio[3] as PassThrough).write(videoFrame(1280, 720));
      const lease = await opened;
      expect(lease.portal).toMatchObject({ width: 1280, height: 720 });
      expect(await owner.destroy(lease.ownedId)).toBe(true);
      await owner.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test("Close cancels consent before bridge readiness and rejects later status", async () => {
    vi.useFakeTimers();
    try {
      const run = child("");
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        spawnPortal: () => run as unknown as ChildProcess,
      });
      const rejected = expect(owner.create({ kind: "automatic" })).rejects.toThrow(
        "PORTAL_CREATE_FAILED",
      );
      await vi.advanceTimersByTimeAsync(20_000);
      await owner.close();
      run.stdout.write("portal-bridges-started\n");
      (run.stdio[5] as PassThrough).write("EIS_READY\n");
      await rejected;
      expect(owner.current()).toBeNull();
      expect(run.exitCode).toBe(0);
      expect(run.stdout.listenerCount("data")).toBe(0);
      expect((run.stdio[5] as PassThrough).listenerCount("data")).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test.each([true, false])(
    "buffered readiness cannot publish after observed SIGTERM (signal field %s)",
    async (setSignalCode) => {
      const run = child("");
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        spawnPortal: () => run as unknown as ChildProcess,
      });
      const rejected = expect(owner.create({ kind: "automatic" })).rejects.toThrow(
        "PORTAL_CREATE_FAILED",
      );
      run.stdout.write("portal-bridges-started\n");
      (run.stdio[5] as PassThrough).write("EIS_READY\n");
      (run.stdio[3] as PassThrough).write(videoFrame(1280, 720));
      if (setSignalCode) run.signalCode = "SIGTERM";
      run.emit("exit", null, "SIGTERM");
      await rejected;
      expect(owner.current()).toBeNull();
      expect(run.kill).not.toHaveBeenCalled();
      // Pipes deliberately remain open; observed exit alone must reject publication.
      expect((run.stdio[3] as PassThrough).destroyed).toBe(false);
      await owner.close();
    },
  );

  test("signalCode blocks published input and pipeline even before the exit event or EOF", async () => {
    const run = child("portal-bridges-started", "EIS_READY");
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      portalDirectory: "/test",
      spawnPortal: () => run as unknown as ChildProcess,
    });
    const opened = owner.create({ kind: "automatic" });
    queueMicrotask(() => (run.stdio[3] as PassThrough).write(videoFrame(1280, 720)));
    const lease = await opened;
    expect(inputReadiness.current?.()).toBe(true);
    run.signalCode = "SIGTERM";
    expect(inputReadiness.current?.()).toBe(false);
    const request = { sourceId: lease.screenId } as Parameters<
      NonNullable<typeof owner.portalPipeline>["start"]
    >[0];
    expect(() => owner.portalPipeline?.start(request)).toThrow("STREAM_UNAVAILABLE");
    run.emit("exit", null, "SIGTERM");
    expect(owner.current()).toBeNull();
    await owner.close();
  });

  test("live bitrate is supported only for the live owner's exact screen", async () => {
    const run = child("portal-bridges-started", "EIS_READY");
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      portalDirectory: "/test",
      spawnPortal: () => run as unknown as ChildProcess,
    });
    expect(owner.portalPipeline?.supportsLiveBitrate?.("virtual-screen-none")).toBe(false);
    const opened = owner.create({ kind: "automatic" });
    queueMicrotask(() => (run.stdio[3] as PassThrough).write(videoFrame(1280, 720)));
    const lease = await opened;
    expect(owner.portalPipeline?.supportsLiveBitrate?.(lease.screenId)).toBe(true);
    expect(owner.portalPipeline?.supportsLiveBitrate?.("another-screen")).toBe(false);
    run.signalCode = "SIGTERM";
    expect(owner.portalPipeline?.supportsLiveBitrate?.(lease.screenId)).toBe(false);
    run.emit("exit", null, "SIGTERM");
    await owner.close();
  });

  test("SIGTERM after bridge readiness cancels media wait with no pipe EOF", async () => {
    vi.useFakeTimers();
    try {
      const run = child("portal-bridges-started", "EIS_READY");
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        spawnPortal: () => run as unknown as ChildProcess,
      });
      const rejected = expect(owner.create({ kind: "automatic" })).rejects.toThrow(
        "PORTAL_CREATE_FAILED",
      );
      await vi.advanceTimersByTimeAsync(0);
      run.signalCode = "SIGTERM";
      run.emit("exit", null, "SIGTERM");
      await rejected;
      expect(owner.current()).toBeNull();
      expect((run.stdio[3] as PassThrough).destroyed).toBe(false);
      expect((run.stdio[3] as PassThrough).listenerCount("data")).toBe(0);
      await owner.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test("SIGTERM after the first frame resolves cannot publish a dead lease", async () => {
    vi.useFakeTimers();
    try {
      const run = child("portal-bridges-started", "EIS_READY");
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        spawnPortal: () => run as unknown as ChildProcess,
      });
      const rejected = expect(owner.create({ kind: "automatic" })).rejects.toThrow(
        "PORTAL_CREATE_FAILED",
      );
      await vi.advanceTimersByTimeAsync(0);
      (run.stdio[3] as PassThrough).write(videoFrame(1280, 720));
      run.signalCode = "SIGTERM";
      run.emit("exit", null, "SIGTERM");
      await rejected;
      expect(owner.current()).toBeNull();
      expect((run.stdio[3] as PassThrough).destroyed).toBe(false);
      await owner.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test("Close during executable prerequisites prevents every late probe spawn", async () => {
    let complete!: (value: boolean) => void;
    const executable = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          complete = resolve;
        }),
    );
    const spawnPortal = vi.fn();
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      portalDirectory: "/test",
      currentDesktop: "KDE",
      sessionType: "wayland",
      executable,
      spawnPortal,
    });
    const checking = owner.probe();
    await owner.close();
    complete(true);
    expect(await checking).toEqual({ supported: false, reason: "capture-unavailable" });
    expect(executable).toHaveBeenCalledTimes(1);
    expect(spawnPortal).not.toHaveBeenCalled();
  });

  test.each(["status-wait", "ready-publication"])(
    "Close owns an adopted probe during %s",
    async (stage) => {
      const probe = child("");
      let adopted!: () => void;
      const adoption = new Promise<void>((resolve) => {
        adopted = resolve;
      });
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        currentDesktop: "KDE",
        sessionType: "wayland",
        executable: async () => true,
        spawnPortal: () => {
          adopted();
          return probe as unknown as ChildProcess;
        },
      });
      const checking = owner.probe();
      await adoption;
      if (stage === "ready-publication") probe.stdout.write("portal-prerequisites-present\n");
      await owner.close();
      expect(await checking).toEqual({ supported: false, reason: "capture-unavailable" });
      expect(probe.exitCode).toBe(0);
      expect(probe.stdout.listenerCount("data")).toBe(0);
    },
  );

  test("unconfirmed probe retirement remains a tombstone after Close", async () => {
    vi.useFakeTimers();
    try {
      const probe = child("", undefined, false);
      let adopted!: () => void;
      const adoption = new Promise<void>((resolve) => {
        adopted = resolve;
      });
      const spawnPortal = vi.fn(() => {
        adopted();
        return probe as unknown as ChildProcess;
      });
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        currentDesktop: "KDE",
        sessionType: "wayland",
        executable: async () => true,
        spawnPortal,
      });
      const checking = owner.probe();
      await adoption;
      const closing = owner.close();
      await vi.advanceTimersByTimeAsync(3_000);
      await closing;
      expect(await checking).toEqual({ supported: false, reason: "capture-unavailable" });
      expect(probe.kill).toHaveBeenCalledTimes(1);
      await expect(owner.create({ kind: "automatic" })).rejects.toThrow("PORTAL_MODE_UNAVAILABLE");
      expect(spawnPortal).toHaveBeenCalledTimes(1);
      probe.signalCode = "SIGTERM";
      probe.emit("exit", null, "SIGTERM");
    } finally {
      vi.useRealTimers();
    }
  });

  test("unconfirmed probe cleanup blocks readiness and Create while the adapter remains open", async () => {
    vi.useFakeTimers();
    try {
      const probe = child("portal-prerequisites-present", undefined, false);
      const spawnPortal = vi.fn(() => probe as unknown as ChildProcess);
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        currentDesktop: "KDE",
        sessionType: "wayland",
        executable: async () => true,
        spawnPortal,
      });
      const checking = owner.probe();
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(3_000);
      expect(await checking).toEqual({ supported: false, reason: "capture-unavailable" });
      expect(await owner.probe()).toEqual({ supported: false, reason: "capture-unavailable" });
      await expect(owner.create({ kind: "automatic" })).rejects.toThrow("PORTAL_MODE_UNAVAILABLE");
      expect(spawnPortal).toHaveBeenCalledTimes(1);
      probe.signalCode = "SIGTERM";
      probe.emit("exit", null, "SIGTERM");
      await owner.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test.each(["GNOME", "KDE", "ubuntu:GNOME", "KDE:Plasma"])(
    "probes exact Wayland candidate %s through portal capabilities",
    async (currentDesktop) => {
      const probe = child("portal-prerequisites-present");
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        currentDesktop,
        sessionType: "wayland",
        portalDirectory: "/test",
        executable: async () => true,
        spawnPortal: () => probe as unknown as ChildProcess,
      });
      expect(await owner.probe()).toEqual({ supported: true, modes: [], automaticMode: true });
      await owner.close();
    },
  );

  test.each([
    ["GNOME", "x11"],
    ["KDE", "x11"],
    ["notgnome", "wayland"],
    ["notkde", "wayland"],
    ["Hyprland", "wayland"],
  ])("rejects noncandidate %s/%s before helper launch", async (currentDesktop, sessionType) => {
    const spawnPortal = vi.fn();
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      currentDesktop,
      sessionType,
      portalDirectory: "/test",
      spawnPortal,
    });
    expect(await owner.probe()).toEqual({ supported: false, reason: "unsupported-platform" });
    expect(spawnPortal).not.toHaveBeenCalled();
    await owner.close();
  });

  test("Close cancels pending Create and rejects late frame/status without registration", async () => {
    const run = child("portal-bridges-started", "EIS_READY");
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      currentDesktop: "KDE",
      sessionType: "wayland",
      portalDirectory: "/test",
      spawnPortal: () => run as unknown as ChildProcess,
    });
    const opened = owner.create({ kind: "automatic" });
    const rejected = expect(opened).rejects.toThrow("PORTAL_CREATE_FAILED");
    await owner.close();
    (run.stdio[3] as PassThrough).write(videoFrame(1280, 720));
    await rejected;
    expect(owner.current()).toBeNull();
    expect(run.exitCode).toBe(0);
    expect((run.stdio[3] as PassThrough).listenerCount("data")).toBe(0);
    await expect(owner.create({ kind: "automatic" })).rejects.toThrow("PORTAL_MODE_UNAVAILABLE");
  });

  test("Close wins after the first frame resolves but before Create registers", async () => {
    const run = child("portal-bridges-started", "EIS_READY");
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      portalDirectory: "/test",
      spawnPortal: () => run as unknown as ChildProcess,
    });
    const opened = owner.create({ kind: "automatic" });
    const rejected = expect(opened).rejects.toThrow("PORTAL_CREATE_FAILED");
    (run.stdio[3] as PassThrough).write(videoFrame(1280, 720));
    await owner.close();
    await rejected;
    expect(owner.current()).toBeNull();
  });

  test("pending Create cleanup shares one deadline and retains an unconfirmed child", async () => {
    vi.useFakeTimers();
    try {
      const run = child("portal-bridges-started", "EIS_READY", false);
      const spawnPortal = vi.fn(() => run as unknown as ChildProcess);
      const owner = createLinuxGnomeVirtualDisplay({
        listScreens: async () => [],
        portalDirectory: "/test",
        spawnPortal,
      });
      const opened = owner.create({ kind: "automatic" });
      const rejected = expect(opened).rejects.toThrow("PORTAL_CREATE_FAILED");
      const closing = owner.close();
      await vi.advanceTimersByTimeAsync(3_000);
      await closing;
      await rejected;
      expect(run.kill).toHaveBeenCalledTimes(1);
      expect(run.kill).toHaveBeenCalledWith("SIGKILL");
      expect(owner.current()).toBeNull();
      await expect(owner.create({ kind: "automatic" })).rejects.toThrow("PORTAL_MODE_UNAVAILABLE");
      expect(spawnPortal).toHaveBeenCalledTimes(1);
      run.exitCode = 0;
      run.emit("exit", 0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("reports a ready portal only while no helper exit is unconfirmed", async () => {
    const probe = child("portal-prerequisites-present");
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      currentDesktop: "GNOME",
      sessionType: "wayland",
      portalDirectory: "/test",
      executable: async () => true,
      spawnPortal: () => probe as unknown as ChildProcess & never,
    });
    expect(await owner.probe()).toEqual({ supported: true, modes: [], automaticMode: true });
    await owner.close();
  });

  test("registers only a frame-proven opaque lease and retires it with the child", async () => {
    const run = child("portal-bridges-started", "EIS_READY");
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      currentDesktop: "GNOME",
      sessionType: "wayland",
      portalDirectory: "/test",
      executable: async () => true,
      spawnPortal: () => run as unknown as ChildProcess & never,
    });
    const opened = owner.create({ kind: "automatic" });
    queueMicrotask(() => (run.stdio[3] as PassThrough).write(videoFrame(1280, 720)));
    const lease = await opened;
    expect(lease.screenId).toMatch(/^virtual-screen-/);
    expect(lease.portal).toMatchObject({ width: 1280, height: 720 });
    expect(owner.current()).toEqual(lease);
    expect(await owner.destroy(lease.ownedId)).toBe(true);
    expect(owner.current()).toBeNull();
  });

  test("Remove timeout remains exclusive through a later probe", async () => {
    const run = child("portal-bridges-started", "EIS_READY", false);
    const probe = child("portal-prerequisites-present");
    const spawnPortal = vi.fn(
      (_python: string, _script: string, mode: "probe" | "run") =>
        (mode === "run" ? run : probe) as unknown as ChildProcess & never,
    );
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      currentDesktop: "GNOME",
      sessionType: "wayland",
      portalDirectory: "/test",
      executable: async () => true,
      spawnPortal,
    });
    const opened = owner.create({ kind: "automatic" });
    queueMicrotask(() => (run.stdio[3] as PassThrough).write(videoFrame()));
    const lease = await opened;
    expect(await owner.destroy(lease.ownedId)).toBe(false);
    expect(owner.current()).toBeNull();
    expect(await owner.probe()).toEqual({ supported: false, reason: "capture-unavailable" });
    await expect(owner.create({ kind: "automatic" })).rejects.toThrow("PORTAL_MODE_UNAVAILABLE");
    expect(spawnPortal).toHaveBeenCalledTimes(1);
    run.exitCode = 0;
    run.emit("exit", 0);
    await owner.close();
  }, 8_000);

  test("an unconfirmed run child remains a tombstone across a probe", async () => {
    const run = child("X".repeat(65), "EIS_READY", false);
    const probe = child("portal-prerequisites-present");
    const spawnPortal = vi.fn(
      (_python: string, _script: string, mode: "probe" | "run") =>
        (mode === "run" ? run : probe) as unknown as ChildProcess & never,
    );
    const owner = createLinuxGnomeVirtualDisplay({
      listScreens: async () => [],
      currentDesktop: "GNOME",
      sessionType: "wayland",
      portalDirectory: "/test",
      executable: async () => true,
      spawnPortal,
    });
    await expect(owner.create({ kind: "automatic" })).rejects.toThrow("PORTAL_CREATE_FAILED");
    expect(await owner.probe()).toEqual({ supported: false, reason: "capture-unavailable" });
    await expect(owner.create({ kind: "automatic" })).rejects.toThrow("PORTAL_MODE_UNAVAILABLE");
    expect(spawnPortal).toHaveBeenCalledTimes(1);
    run.exitCode = 0;
    run.emit("exit", 0);
    await owner.close();
  }, 8_000);
});
