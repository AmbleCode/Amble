import { EventEmitter } from "node:events";
import { describe, expect, test, vi } from "vitest";
import { createNativeVirtualDisplay, VIRTUAL_DISPLAY_MODES } from "./native.js";
vi.mock("electron-log/main", () => ({ default: { info: vi.fn() } }));

vi.mock("electron", () => ({ app: { isPackaged: false, getAppPath: () => "/fixture" } }));

function helper(reply: string) {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter;
    stdin: EventEmitter & { end: () => void };
    exitCode: number | null;
    signalCode: string | null;
    kill: ReturnType<typeof vi.fn>;
    reply: () => void;
  };
  child.stdout = new EventEmitter();
  child.exitCode = null;
  child.signalCode = null;
  child.stdin = Object.assign(new EventEmitter(), {
    end: () => {
      child.exitCode = 0;
      child.emit("exit", 0);
    },
  });
  child.kill = vi.fn(() => {
    child.signalCode = "SIGTERM";
    child.emit("exit", null, "SIGTERM");
  });
  child.reply = () => queueMicrotask(() => child.stdout.emit("data", Buffer.from(`${reply}\n`)));
  return child;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

describe("native virtual display", () => {
  test.each(["darwin", "win32"] as const)(
    "%s negotiates custom refresh separately and forwards the exact rate",
    async (platform) => {
      const display = helper("display:999");
      let visible = false;
      const launch = vi.fn((_path: string, args: readonly string[]) => {
        const replies: Record<string, string> = {
          "--probe": platform === "darwin" ? "supported" : "supported-vdd-25.7.23-service-1",
          "--probe-custom":
            platform === "darwin"
              ? "supported-custom-1"
              : "supported-vdd-25.7.23-service-2-custom-1",
          "--probe-refresh":
            platform === "darwin"
              ? "supported-custom-refresh-1"
              : "supported-vdd-25.7.23-service-3-refresh-1",
        };
        let child;
        if (replies[args[0]]) child = helper(replies[args[0]]);
        else {
          expect(args).toEqual(["1920", "1080", "144"]);
          visible = true;
          child = display;
        }
        child.reply();
        return child as never;
      });
      const native = createNativeVirtualDisplay({
        platform,
        windowsBackend: "vdd",
        arch: "x64",
        spawnHelper: launch,
        listScreens: async () =>
          visible && display.exitCode === null ? [{ id: "desktop-screen-999" }] : [],
        isHelperExecutable: async () => true,
      });
      expect(await native.probe()).toMatchObject({ customRefreshRate: { minHz: 30, maxHz: 240 } });
      const lease = await native.create({
        kind: "custom",
        width: 1920,
        height: 1080,
        refreshHz: 144,
      });
      expect(lease.osScreenId).toBe("desktop-screen-999");
      await native.close();
    },
  );
  test.each(["darwin", "win32"] as const)(
    "%s advertises custom sizes only after a separate native capability probe",
    async (platform) => {
      const display = helper("display:999");
      let visible = false;
      const launch = vi.fn((_path: string, args: readonly string[]) => {
        let child;
        if (args[0] === "--probe")
          child = helper(platform === "darwin" ? "supported" : "supported-vdd-25.7.23-service-1");
        else if (args[0] === "--probe-custom")
          child = helper(
            platform === "darwin"
              ? "supported-custom-1"
              : "supported-vdd-25.7.23-service-2-custom-1",
          );
        else if (args[0] === "--probe-refresh") child = helper("unsupported");
        else {
          expect(args).toEqual(["390", "844"]);
          visible = true;
          child = display;
        }
        child.reply();
        return child as never;
      });
      const native = createNativeVirtualDisplay({
        platform,
        windowsBackend: "vdd",
        arch: "x64",
        spawnHelper: launch,
        listScreens: async () =>
          visible && display.exitCode === null ? [{ id: "desktop-screen-999" }] : [],
        isHelperExecutable: async () => true,
      });
      expect(await native.probe()).toMatchObject({
        supported: true,
        customMode: { minWidth: 320, maxHeight: 7680, refreshHz: 60 },
      });
      const lease = await native.create({ kind: "custom", width: 390, height: 844, refreshHz: 60 });
      expect(lease.osScreenId).toBe("desktop-screen-999");
      expect(await native.destroy("another-owner")).toBe(false);
      expect(await native.destroy(lease.ownedId)).toBe(true);
      expect(native.current()).toBeNull();
      await native.close();
    },
  );
  test.each(["unsupported", "supported-custom-unknown"])(
    "an older/custom-unready helper (%s) retains presets and denies custom creation",
    async (customReply) => {
      const launch = vi.fn((_path: string, args: readonly string[]) => {
        expect(args[0]).toMatch(/^--probe/);
        const child = helper(args[0] === "--probe" ? "supported" : customReply);
        child.reply();
        return child as never;
      });
      const native = createNativeVirtualDisplay({
        platform: "darwin",
        spawnHelper: launch,
        listScreens: async () => [],
        isHelperExecutable: async () => true,
      });
      expect(await native.probe()).toEqual({ supported: true, modes: VIRTUAL_DISPLAY_MODES });
      await expect(
        native.create({ kind: "custom", width: 390, height: 844, refreshHz: 60 }),
      ).rejects.toThrow("VIRTUAL_DISPLAY_UNAVAILABLE");
      expect(launch.mock.calls.every((call) => call[1][0]?.startsWith("--probe"))).toBe(true);
      await native.close();
    },
  );
  test("Windows ARM64 does not advertise the x64 VDD package or launch an emulated helper", async () => {
    const spawnHelper = vi.fn();
    const native = createNativeVirtualDisplay({
      platform: "win32",
      arch: "arm64",
      windowsBackend: "vdd",
      listScreens: async () => [],
      spawnHelper,
      isHelperExecutable: async () => true,
    });
    expect(await native.probe()).toEqual({ supported: false, reason: "unsupported-platform" });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_UNAVAILABLE",
    );
    expect(spawnHelper).not.toHaveBeenCalled();
    await native.close();
  });
  test.each([
    "supported",
    "setup-required",
    "supported-vdd-25.7.23",
    "supported-vdd-25.7.23-headless-1",
    "supported-vdd-unknown",
  ])("VDD rejects %s without borrowing the legacy driver qualification", async (reply) => {
    const legacy = vi.fn(async () => true);
    const spawnHelper = vi.fn((_path, args) => {
      expect(args).toEqual(["--probe"]);
      const child = helper(reply);
      child.reply();
      return child as never;
    });
    const native = createNativeVirtualDisplay({
      platform: "win32",
      windowsBackend: "vdd",
      arch: "x64",
      windowsDriverQualified: legacy,
      helperPath: "C:/fixture/amble-vdd.exe",
      isHelperExecutable: async () => true,
      listScreens: async () => [],
      spawnHelper,
    });
    expect(await native.probe()).toEqual({ supported: false, reason: "helper-failed" });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_UNAVAILABLE",
    );
    expect(legacy).not.toHaveBeenCalled();
    expect(spawnHelper).toHaveBeenCalledTimes(2);
    await native.close();
  });

  test("VDD rechecks its protected package before Create and reuses exact-source cleanup", async () => {
    const display = helper("display:876");
    let visible = false;
    const spawnHelper = vi.fn((_path, args) => {
      if (args[0] === "--probe") {
        const probe = helper("supported-vdd-25.7.23-service-1");
        probe.reply();
        return probe as never;
      }
      if (args[0] === "--probe-custom") {
        const probe = helper("unsupported");
        probe.reply();
        return probe as never;
      }
      expect(args).toEqual(["1920", "1080"]);
      visible = true;
      display.reply();
      return display as never;
    });
    const native = createNativeVirtualDisplay({
      platform: "win32",
      windowsBackend: "vdd",
      arch: "x64",
      helperPath: "C:/fixture/amble-vdd.exe",
      isHelperExecutable: async () => true,
      spawnHelper,
      listScreens: async () =>
        visible && display.exitCode === null ? [{ id: "desktop-screen-876" }] : [],
    });
    expect(await native.probe()).toEqual({
      supported: true,
      modes: [
        { width: 1920, height: 1080, refreshHz: 60 },
        { width: 2560, height: 1440, refreshHz: 60 },
      ],
    });
    const lease = await native.create(VIRTUAL_DISPLAY_MODES[1]);
    expect(spawnHelper.mock.calls.map((call) => call[1])).toEqual([
      ["--probe"],
      ["--probe-custom"],
      ["--probe"],
      ["--probe-custom"],
      ["1920", "1080"],
    ]);
    expect(lease.osScreenId).toBe("desktop-screen-876");
    expect(await native.destroy("some-other-owner")).toBe(false);
    expect(display.exitCode).toBeNull();
    expect(await native.destroy(lease.ownedId)).toBe(true);
    expect(native.current()).toBeNull();
    expect(native.excludedOsScreenIds()).toEqual([]);
    await native.close();
  });

  test("Close during the VDD Create prerequisite probe prevents a late service request", async () => {
    const probe = helper("supported-vdd-25.7.23-service-1");
    const entered = deferred<void>();
    const launch = vi.fn(() => {
      entered.resolve();
      return probe as never;
    });
    const native = createNativeVirtualDisplay({
      platform: "win32",
      windowsBackend: "vdd",
      arch: "x64",
      helperPath: "C:/fixture/amble-vdd.exe",
      isHelperExecutable: async () => true,
      spawnHelper: launch,
      listScreens: async () => [],
    });
    const creating = native.create(VIRTUAL_DISPLAY_MODES[1]);
    const rejected = expect(creating).rejects.toThrow("VIRTUAL_DISPLAY_UNAVAILABLE");
    await entered.promise;
    await native.close();
    probe.reply();
    await rejected;
    expect(launch).toHaveBeenCalledTimes(1);
    expect(probe.exitCode).toBe(0);
    expect(native.current()).toBeNull();
  });

  test("VDD refuses unadvertised 720p before launching a creation helper", async () => {
    const spawnHelper = vi.fn((_path, args) => {
      expect(["--probe", "--probe-custom"]).toContain(args[0]);
      const child = helper(
        args[0] === "--probe" ? "supported-vdd-25.7.23-service-1" : "unsupported",
      );
      child.reply();
      return child as never;
    });
    const native = createNativeVirtualDisplay({
      platform: "win32",
      arch: "x64",
      windowsBackend: "vdd",
      helperPath: "C:/fixture/amble-vdd.exe",
      isHelperExecutable: async () => true,
      listScreens: async () => [],
      spawnHelper,
    });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_UNAVAILABLE",
    );
    expect(spawnHelper.mock.calls.map((call) => call[1])).toEqual([
      ["--probe"],
      ["--probe-custom"],
    ]);
    expect(native.current()).toBeNull();
    await native.close();
  });

  test.each(["darwin", "win32"] as const)(
    "%s Close retires a Create awaiting enumeration and rejects late publication",
    async (platform) => {
      const child = helper("display:987");
      const end = vi.spyOn(child.stdin, "end");
      const enumeration = deferred<Array<{ id: string }>>();
      const entered = deferred<void>();
      const listScreens = vi
        .fn(async (): Promise<Array<{ id: string }>> => [])
        .mockResolvedValueOnce([])
        .mockImplementationOnce(() => {
          entered.resolve();
          return enumeration.promise;
        });
      const spawnHelper = vi.fn(() => {
        child.reply();
        return child as never;
      });
      const native = createNativeVirtualDisplay({
        platform,
        helperPath: "/fixture/helper",
        windowsDriverQualified: async () => true,
        isHelperExecutable: async () => true,
        listScreens,
        spawnHelper,
      });
      const creating = native.create(VIRTUAL_DISPLAY_MODES[0]);
      const rejected = expect(creating).rejects.toThrow("VIRTUAL_DISPLAY_UNAVAILABLE");
      await entered.promise;
      await native.close();
      expect(child.exitCode).toBe(0);
      expect(end).toHaveBeenCalledTimes(1);
      enumeration.resolve([{ id: "desktop-screen-987" }]);
      await rejected;
      expect(native.current()).toBeNull();
      expect(native.excludedOsScreenIds()).toEqual([]);
      expect(await native.probe()).toEqual({ supported: false, reason: "helper-failed" });
      expect(spawnHelper).toHaveBeenCalledTimes(1);
    },
  );

  test("Close during Create prerequisites prevents a late helper launch", async () => {
    const executable = deferred<boolean>();
    const entered = deferred<void>();
    const spawnHelper = vi.fn();
    const listScreens = vi.fn(async () => []);
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      listScreens,
      spawnHelper,
      isHelperExecutable: () => {
        entered.resolve();
        return executable.promise;
      },
    });
    const creating = native.create(VIRTUAL_DISPLAY_MODES[0]);
    const rejected = expect(creating).rejects.toThrow("VIRTUAL_DISPLAY_UNAVAILABLE");
    await entered.promise;
    await native.close();
    executable.resolve(true);
    await rejected;
    expect(spawnHelper).not.toHaveBeenCalled();
    expect(listScreens).not.toHaveBeenCalled();
    expect(native.current()).toBeNull();
  });

  test("Close during probe prerequisites prevents a late helper launch", async () => {
    const executable = deferred<boolean>();
    const entered = deferred<void>();
    const spawnHelper = vi.fn();
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      listScreens: async () => [],
      spawnHelper,
      isHelperExecutable: () => {
        entered.resolve();
        return executable.promise;
      },
    });
    const probing = native.probe();
    await entered.promise;
    await native.close();
    executable.resolve(true);
    expect(await probing).toEqual({ supported: false, reason: "helper-failed" });
    expect(spawnHelper).not.toHaveBeenCalled();
  });

  test("Close owns a probe child and prevents a late ready answer", async () => {
    const child = helper("supported");
    const end = vi.spyOn(child.stdin, "end");
    const spawned = deferred<void>();
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      listScreens: async () => [],
      isHelperExecutable: async () => true,
      spawnHelper: () => {
        spawned.resolve();
        return child as never;
      },
    });
    const probing = native.probe();
    await spawned.promise;
    await native.close();
    child.reply();
    expect(await probing).toEqual({ supported: false, reason: "helper-failed" });
    expect(child.exitCode).toBe(0);
    expect(end).toHaveBeenCalledTimes(1);
  });

  test("an unconfirmed probe exit blocks Create until cleanup is confirmed", async () => {
    vi.useFakeTimers();
    const child = helper("supported");
    child.stdin.end = vi.fn();
    child.kill = vi.fn(() => true);
    const spawnHelper = vi.fn(() => {
      child.reply();
      return child as never;
    });
    const native = createNativeVirtualDisplay({
      platform: "win32",
      windowsDriverQualified: async () => true,
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () => [],
      wait: async () => undefined,
      spawnHelper,
    });
    try {
      const probing = native.probe();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(await probing).toEqual({ supported: false, reason: "helper-failed" });
      const creating = native.create(VIRTUAL_DISPLAY_MODES[0]);
      const rejected = expect(creating).rejects.toThrow("VIRTUAL_DISPLAY_UNAVAILABLE");
      await vi.advanceTimersByTimeAsync(2_000);
      await rejected;
      expect(spawnHelper).toHaveBeenCalledTimes(1);
      expect(native.current()).toBeNull();
    } finally {
      child.exitCode = 0;
      child.emit("exit", 0);
      await native.close();
      vi.useRealTimers();
    }
  });

  test("a late disappearance poll cannot clear a newer lease with a reused OS id", async () => {
    vi.useFakeTimers();
    const first = helper("display:987");
    const second = helper("display:987");
    const oldPoll = deferred<Array<{ id: string }>>();
    const pollStarted = deferred<void>();
    let phase: "first" | "poll" | "second" = "first";
    let launches = 0;
    let oldVisible = true;
    const unavailable = vi.fn();
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () => {
        if (phase === "poll") {
          pollStarted.resolve();
          return oldPoll.promise;
        }
        const visible =
          phase === "first" ? launches > 0 && oldVisible : launches > 1 && second.exitCode === null;
        return visible ? [{ id: "desktop-screen-987" }] : [];
      },
      wait: async () => undefined,
      spawnHelper: () => {
        const child = launches++ === 0 ? first : second;
        child.reply();
        return child as never;
      },
      onUnavailable: unavailable,
    });
    try {
      const old = await native.create(VIRTUAL_DISPLAY_MODES[0]);
      expect(await native.destroy(old.ownedId)).toBe(false);
      phase = "poll";
      await vi.advanceTimersByTimeAsync(1_000);
      await pollStarted.promise;
      phase = "first";
      oldVisible = false;
      expect(await native.destroy(old.ownedId)).toBe(true);
      phase = "second";
      const current = await native.create(VIRTUAL_DISPLAY_MODES[0]);
      oldPoll.resolve([]);
      await vi.advanceTimersByTimeAsync(0);
      expect(native.current()).toEqual(current);
      expect(native.excludedOsScreenIds()).toEqual(["desktop-screen-987"]);
      expect(unavailable).not.toHaveBeenCalled();
    } finally {
      oldPoll.resolve([]);
      phase = "second";
      await native.close();
      vi.useRealTimers();
    }
  });
  test("does not advertise Linux without a qualified capture path", async () => {
    const platform = "linux";
    const spawnHelper = vi.fn();
    const native = createNativeVirtualDisplay({
      platform,
      helperPath: "/fixture/helper",
      listScreens: async () => [],
      spawnHelper,
    });
    expect(await native.probe()).toEqual({ supported: false, reason: "unsupported-platform" });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_UNAVAILABLE",
    );
    expect(spawnHelper).not.toHaveBeenCalled();
  });

  test("keeps GNOME portal capture unavailable until the host is qualified", async () => {
    vi.stubEnv("XDG_SESSION_TYPE", "wayland");
    vi.stubEnv("XDG_CURRENT_DESKTOP", "GNOME");
    try {
      const unqualified = createNativeVirtualDisplay({
        platform: "linux",
        helperPath: "/fixture/helper",
        listScreens: async () => [],
        gnomePortalQualified: () => false,
      });
      expect(await unqualified.probe()).toEqual({
        supported: false,
        reason: "unsupported-platform",
      });

      const qualified = createNativeVirtualDisplay({
        platform: "linux",
        helperPath: "/fixture/helper",
        listScreens: async () => [],
        gnomePortalQualified: () => true,
      });
      // The gate opens; the local portal prerequisites then decide readiness.
      expect(await qualified.probe()).toEqual({ supported: false, reason: "helper-missing" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("KDE cannot inherit GNOME qualification or its local trial flag", async () => {
    vi.stubEnv("XDG_SESSION_TYPE", "wayland");
    vi.stubEnv("XDG_CURRENT_DESKTOP", "KDE");
    vi.stubEnv("AMBLE_GNOMME_PORTAL_VIRTUAL_DISPLAY", "1");
    const gnomePortalQualified = vi.fn(() => true);
    try {
      const native = createNativeVirtualDisplay({
        platform: "linux",
        listScreens: async () => [],
        gnomePortalQualified,
      });
      expect(await native.probe()).toEqual({ supported: false, reason: "unsupported-platform" });
      await expect(native.create({ kind: "automatic" })).rejects.toThrow(
        "VIRTUAL_DISPLAY_UNAVAILABLE",
      );
      expect(gnomePortalQualified).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test.each(["KDE", "plasma:KDE"])(
    "selects the explicitly qualified KDE portal for exact desktop tokens in %s",
    async (currentDesktop) => {
      vi.stubEnv("XDG_SESSION_TYPE", "wayland");
      vi.stubEnv("XDG_CURRENT_DESKTOP", currentDesktop);
      const linuxPortalQualified = vi.fn((desktop: "gnome" | "kde") => desktop === "kde");
      try {
        const native = createNativeVirtualDisplay({
          platform: "linux",
          listScreens: async () => [],
          linuxPortalQualified,
        });
        // Qualification admits the portal path; local prerequisites still gate readiness.
        expect(await native.probe()).toEqual({ supported: false, reason: "helper-missing" });
        expect(linuxPortalQualified).toHaveBeenCalledExactlyOnceWith("kde");
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  test("explicit portal denial takes precedence over the legacy GNOME qualification", async () => {
    vi.stubEnv("XDG_SESSION_TYPE", "wayland");
    vi.stubEnv("XDG_CURRENT_DESKTOP", "GNOME");
    vi.stubEnv("AMBLE_GNOMME_PORTAL_VIRTUAL_DISPLAY", "1");
    const gnomePortalQualified = vi.fn(() => true);
    const linuxPortalQualified = vi.fn(() => false);
    try {
      const native = createNativeVirtualDisplay({
        platform: "linux",
        listScreens: async () => [],
        gnomePortalQualified,
        linuxPortalQualified,
      });
      expect(await native.probe()).toEqual({ supported: false, reason: "unsupported-platform" });
      expect(linuxPortalQualified).toHaveBeenCalledExactlyOnceWith("gnome");
      expect(gnomePortalQualified).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test.each([
    ["x11", "KDE"],
    ["wayland", "not-KDE"],
    ["wayland", "GNOME-Classic"],
  ])("does not qualify %s with desktop %s", async (sessionType, currentDesktop) => {
    vi.stubEnv("XDG_SESSION_TYPE", sessionType);
    vi.stubEnv("XDG_CURRENT_DESKTOP", currentDesktop);
    const linuxPortalQualified = vi.fn(() => true);
    try {
      const native = createNativeVirtualDisplay({
        platform: "linux",
        listScreens: async () => [],
        linuxPortalQualified,
      });
      expect(await native.probe()).toEqual({ supported: false, reason: "unsupported-platform" });
      expect(linuxPortalQualified).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test.each(["GNOME:KDE", "KDE:GNOME"])(
    "rejects ambiguous portal desktop %s without consulting qualification",
    async (currentDesktop) => {
      vi.stubEnv("XDG_SESSION_TYPE", "wayland");
      vi.stubEnv("XDG_CURRENT_DESKTOP", currentDesktop);
      vi.stubEnv("AMBLE_GNOMME_PORTAL_VIRTUAL_DISPLAY", "1");
      const gnomePortalQualified = vi.fn(() => true);
      const linuxPortalQualified = vi.fn(() => true);
      try {
        const native = createNativeVirtualDisplay({
          platform: "linux",
          listScreens: async () => [],
          gnomePortalQualified,
          linuxPortalQualified,
        });
        expect(await native.probe()).toEqual({ supported: false, reason: "unsupported-platform" });
        await expect(native.create({ kind: "automatic" })).rejects.toThrow(
          "VIRTUAL_DISPLAY_UNAVAILABLE",
        );
        expect(gnomePortalQualified).not.toHaveBeenCalled();
        expect(linuxPortalQualified).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  test("Windows reports setup required when no compatible driver answers", async () => {
    const spawnHelper = vi.fn();
    const native = createNativeVirtualDisplay({
      platform: "win32",
      helperPath: "C:/fixture/amble-virtual-display.exe",
      isHelperExecutable: async () => true,
      listScreens: async () => [],
      spawnHelper,
    });
    expect(await native.probe()).toEqual({ supported: false, reason: "helper-failed" });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_UNAVAILABLE",
    );
    expect(spawnHelper).not.toHaveBeenCalled();
  });

  test("Windows uses one owned process and exact mapped source", async () => {
    const child = helper("display:987");
    let appeared = false;
    const native = createNativeVirtualDisplay({
      platform: "win32",
      windowsDriverQualified: async () => true,
      helperPath: "C:/fixture/amble-virtual-display.exe",
      isHelperExecutable: async () => true,
      listScreens: async () =>
        appeared && child.exitCode === null ? [{ id: "desktop-screen-987" }] : [],
      wait: async () => {
        appeared = true;
      },
      spawnHelper: (_path, args) => {
        expect(args).toEqual(["1920", "1080"]);
        child.reply();
        return child as never;
      },
    });
    const created = await native.create(VIRTUAL_DISPLAY_MODES[1]);
    expect(created.osScreenId).toBe("desktop-screen-987");
    expect(await native.destroy("not-owned")).toBe(false);
    expect(await native.destroy(created.ownedId)).toBe(true);
  });

  test("macOS capture permission is required before advertising Create", async () => {
    const spawnHelper = vi.fn();
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      screenCaptureGranted: () => false,
      isHelperExecutable: async () => true,
      listScreens: async () => [],
      spawnHelper,
    });
    expect(await native.probe()).toEqual({
      supported: false,
      reason: "capture-permission-required",
    });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_UNAVAILABLE",
    );
    expect(spawnHelper).not.toHaveBeenCalled();
  });

  test("creates only after exact Electron screen mapping and removes only its owned id", async () => {
    const child = helper("display:987");
    let discover = false;
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () =>
        discover && child.exitCode === null
          ? [{ id: "desktop-screen-987" }]
          : [{ id: "desktop-screen-123" }],
      wait: async () => {
        discover = true;
      },
      spawnHelper: (_path, args) => {
        expect(args).toEqual(["1920", "1080"]);
        child.reply();
        return child as never;
      },
    });
    const result = await native.create(VIRTUAL_DISPLAY_MODES[1]);
    expect(result.osScreenId).toBe("desktop-screen-987");
    expect(result.screenId).toMatch(/^virtual-screen-[0-9a-f-]{36}$/);
    expect(native.current()).toEqual(result);
    expect(await native.destroy("desktop-screen-123")).toBe(false);
    expect(child.exitCode).toBeNull();
    expect(await native.destroy(result.ownedId)).toBe(true);
    expect(native.current()).toBeNull();
    expect(child.exitCode).toBe(0);
  });

  test("cleans a created helper when Electron never maps its exact display", async () => {
    const child = helper("display:987");
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () => [{ id: "desktop-screen-123" }],
      wait: async () => undefined,
      spawnHelper: () => {
        child.reply();
        return child as never;
      },
    });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_SCREEN_NOT_ENUMERATED",
    );
    expect(native.current()).toBeNull();
    expect(child.exitCode).toBe(0);
  });

  test("blocks a second Create after failed mapping and an unconfirmed helper stop", async () => {
    vi.useFakeTimers();
    try {
      const stuck = helper("display:987");
      stuck.stdin.end = vi.fn();
      stuck.kill = vi.fn(() => true);
      const probeChild = helper("supported");
      const spawnHelper = vi.fn((_path: string, args: readonly string[]) => {
        if (args[0] === "--probe") {
          probeChild.reply();
          return probeChild as never;
        }
        stuck.reply();
        return stuck as never;
      });
      const native = createNativeVirtualDisplay({
        platform: "darwin",
        helperPath: "/fixture/helper",
        isHelperExecutable: async () => true,
        listScreens: async () => [],
        wait: async () => undefined,
        spawnHelper,
      });
      const first = expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
        "VIRTUAL_DISPLAY_SCREEN_NOT_ENUMERATED",
      );
      await vi.advanceTimersByTimeAsync(2_100);
      await first;
      expect(native.excludedOsScreenIds()).toContain("desktop-screen-987");
      expect(await native.probe()).toEqual({ supported: false, reason: "helper-failed" });
      await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
        "VIRTUAL_DISPLAY_UNAVAILABLE",
      );
      expect(spawnHelper).toHaveBeenCalledTimes(1);
      stuck.exitCode = 0;
      stuck.emit("exit", 0);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(native.excludedOsScreenIds()).toEqual([]);
      expect(await native.probe()).toEqual({ supported: true, modes: VIRTUAL_DISPLAY_MODES });
    } finally {
      vi.useRealTimers();
    }
  });

  test("a helper reporting an existing physical id never tombstones that screen", async () => {
    const child = helper("display:123");
    const probeChild = helper("supported");
    const spawnHelper = vi.fn((_path: string, args: readonly string[]) => {
      const selected = args[0] === "--probe" ? probeChild : child;
      selected.reply();
      return selected as never;
    });
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () => [{ id: "desktop-screen-123" }],
      wait: async () => undefined,
      spawnHelper,
    });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_SCREEN_NOT_ENUMERATED",
    );
    expect(native.excludedOsScreenIds()).toEqual([]);
    expect(child.exitCode).toBe(0);
    expect(await native.probe()).toEqual({ supported: true, modes: VIRTUAL_DISPLAY_MODES });
  });

  test("rejects a second screen and closes the single owned process", async () => {
    const child = helper("display:987");
    let spawned = false;
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () =>
        spawned && child.exitCode === null ? [{ id: "desktop-screen-987" }] : [],
      spawnHelper: () => {
        spawned = true;
        child.reply();
        return child as never;
      },
    });
    await native.create(VIRTUAL_DISPLAY_MODES[0]);
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_UNAVAILABLE",
    );
    await native.close();
    expect(native.current()).toBeNull();
    expect(child.exitCode).toBe(0);
  });

  test("unexpected helper exit clears ownership and reports only that screen", async () => {
    const child = helper("display:987");
    let spawned = false;
    const unavailable = vi.fn();
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () =>
        spawned && child.exitCode === null ? [{ id: "desktop-screen-987" }] : [],
      spawnHelper: () => {
        spawned = true;
        child.reply();
        return child as never;
      },
      onUnavailable: unavailable,
    });
    const created = await native.create(VIRTUAL_DISPLAY_MODES[0]);
    child.exitCode = 4;
    child.emit("exit", 4);
    expect(native.current()).toBeNull();
    expect(unavailable).toHaveBeenCalledExactlyOnceWith(created.ownedId);
  });

  test("refuses a helper that exits during exact screen enumeration", async () => {
    const child = helper("display:987");
    let checks = 0;
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () => {
        checks += 1;
        if (checks === 2) {
          child.exitCode = 4;
          child.emit("exit", 4);
          return [{ id: "desktop-screen-987" }];
        }
        return [];
      },
      spawnHelper: () => {
        child.reply();
        return child as never;
      },
    });
    await expect(native.create(VIRTUAL_DISPLAY_MODES[0])).rejects.toThrow(
      "VIRTUAL_DISPLAY_HELPER_EXITED",
    );
    expect(native.current()).toBeNull();
    expect(native.excludedOsScreenIds()).toEqual([]);
  });

  test("does not complete Remove while the owned OS screen remains visible", async () => {
    const child = helper("display:987");
    let spawned = false;
    let visible = true;
    const native = createNativeVirtualDisplay({
      platform: "darwin",
      helperPath: "/fixture/helper",
      isHelperExecutable: async () => true,
      listScreens: async () => (spawned && visible ? [{ id: "desktop-screen-987" }] : []),
      wait: async () => undefined,
      spawnHelper: () => {
        spawned = true;
        child.reply();
        return child as never;
      },
    });
    const created = await native.create(VIRTUAL_DISPLAY_MODES[0]);
    expect(await native.destroy(created.ownedId)).toBe(false);
    expect(native.current()).toEqual(created);
    expect(native.excludedOsScreenIds()).toContain(created.osScreenId);
    visible = false;
    expect(await native.destroy(created.ownedId)).toBe(true);
    expect(native.current()).toBeNull();
    expect(native.excludedOsScreenIds()).toEqual([]);
  });

  test("eventually retires a screen that disappears after the Remove deadline", async () => {
    vi.useFakeTimers();
    try {
      const child = helper("display:987");
      let spawned = false;
      let visible = true;
      const unavailable = vi.fn();
      const native = createNativeVirtualDisplay({
        platform: "darwin",
        helperPath: "/fixture/helper",
        isHelperExecutable: async () => true,
        listScreens: async () => (spawned && visible ? [{ id: "desktop-screen-987" }] : []),
        wait: async () => undefined,
        spawnHelper: () => {
          spawned = true;
          child.reply();
          return child as never;
        },
        onUnavailable: unavailable,
      });
      const created = await native.create(VIRTUAL_DISPLAY_MODES[0]);
      expect(await native.destroy(created.ownedId)).toBe(false);
      expect(native.current()).toEqual(created);
      visible = false;
      await vi.advanceTimersByTimeAsync(1_000);
      expect(native.current()).toBeNull();
      expect(unavailable).toHaveBeenCalledExactlyOnceWith(created.ownedId);
      expect(native.excludedOsScreenIds()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
