import { describe, expect, it, vi } from "vitest";
import { createSystemIosSimulatorTarget, IosTargetError, type IosTargetRun } from "./ios-target.js";

const id = "123e4567-e89b-12d3-a456-426614174000";
const other = "123e4567-e89b-12d3-a456-426614174001";
const devices = (uuid = id, name = "Amble-test") =>
  JSON.stringify({
    devices: {
      "com.apple.CoreSimulator.SimRuntime.iOS-27-0": [
        { udid: uuid, name, state: "Shutdown", isAvailable: true },
      ],
    },
  });
function fixture(overrides: { run?: IosTargetRun } = {}) {
  const calls: string[][] = [];
  let createdName = "Amble-test";
  const run =
    overrides.run ??
    (async (_executable, args) => {
      calls.push([...args]);
      if (args[1] === "create") {
        createdName = String(args[2]);
        return { exitCode: 0, stdout: `${id}\n`, stderr: "" };
      }
      if (args[1] === "list") return { exitCode: 0, stdout: devices(id, createdName), stderr: "" };
      return { exitCode: 0, stdout: "", stderr: "" };
    });
  return { calls, run };
}

describe("managed iOS simulator target", () => {
  it("preserves the simulator destination spelling returned by Apple while verifying UUID identity", async () => {
    let name = "";
    const owned = id.toUpperCase();
    const run: IosTargetRun = async (_command, args) => {
      if (args[1] === "create") {
        name = args[2]!;
        return { exitCode: 0, stdout: owned, stderr: "" };
      }
      return { exitCode: 0, stdout: args[1] === "list" ? devices(owned, name) : "", stderr: "" };
    };
    const target = await createSystemIosSimulatorTarget({
      cwd: "/tmp",
      platform: "darwin",
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      run,
    });
    expect(target.simulatorId).toBe(owned);
    const lease = await target.owner.acquire(owned, {
      signal: new AbortController().signal,
      timeoutMs: 1000,
    });
    expect(lease.simulatorId).toBe(owned);
    await lease.release();
    await target.dispose();
  });
  it("reconciles a created device after the process owner rejects cancellation without stdout", async () => {
    const controller = new AbortController();
    const calls: string[][] = [];
    let name = "";
    const run: IosTargetRun = async (_executable, args) => {
      calls.push([...args]);
      if (args[1] === "create") {
        name = args[2]!;
        controller.abort();
        throw new Error("NATIVE_COMMAND_CANCELLED");
      }
      return { exitCode: 0, stdout: args[1] === "list" ? devices(id, name) : "", stderr: "" };
    };
    await expect(
      createSystemIosSimulatorTarget({
        runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
        deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
        cwd: "/tmp",
        platform: "darwin",
        signal: controller.signal,
        run,
      }),
    ).rejects.toMatchObject({ code: "IOS_TARGET_CANCELED" });
    expect(calls).toContainEqual(["simctl", "delete", id]);
  });

  it("release aborts and awaits in-flight target commands before deleting, and retries deletion", async () => {
    const calls: string[] = [];
    let name = "";
    let deletes = 0;
    const run: IosTargetRun = async (_executable, args, options) => {
      calls.push(args[1]!);
      if (args[1] === "create") {
        name = args[2]!;
        return { exitCode: 0, stdout: id, stderr: "" };
      }
      if (args[1] === "install") {
        await new Promise<void>((resolve) =>
          options.signal.addEventListener(
            "abort",
            () => {
              calls.push("install-aborted");
              resolve();
            },
            { once: true },
          ),
        );
        throw new Error("NATIVE_COMMAND_CANCELLED");
      }
      if (args[1] === "delete" && deletes++ === 0) return { exitCode: 1, stdout: "", stderr: "" };
      return { exitCode: 0, stdout: args[1] === "list" ? devices(id, name) : "", stderr: "" };
    };
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run,
    });
    const lease = await target.owner.acquire(id, {
      signal: new AbortController().signal,
      timeoutMs: 1000,
    });
    const installing = lease.install("/tmp/app.app", {
      signal: new AbortController().signal,
      timeoutMs: 1000,
    });
    const rejected = expect(installing).rejects.toMatchObject({ code: "IOS_TARGET_CANCELED" });
    await vi.waitFor(() => expect(calls).toContain("install"));
    await expect(lease.release()).rejects.toMatchObject({ code: "IOS_TARGET_CLEANUP_FAILED" });
    await rejected;
    expect(calls.indexOf("install-aborted")).toBeLessThan(calls.indexOf("delete"));
    await expect(lease.release()).resolves.toBeUndefined();
    expect(deletes).toBe(2);
    await expect(
      lease.launch("com.example.app", { signal: new AbortController().signal, timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: "IOS_TARGET_INVALID" });
  });
  it("creates, verifies, boots, and cleans only its exact UUID", async () => {
    const f = fixture();
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run: f.run,
    });
    const lease = await target.owner.acquire(target.simulatorId, {
      signal: new AbortController().signal,
      timeoutMs: 1000,
    });
    await lease.install("/tmp/app.app", { signal: new AbortController().signal, timeoutMs: 1000 });
    await lease.release();
    expect(f.calls).toContainEqual([
      "simctl",
      "create",
      expect.any(String),
      "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
    ]);
    expect(f.calls).toContainEqual(["simctl", "boot", id]);
    expect(f.calls).toContainEqual(["simctl", "bootstatus", id, "-b"]);
    expect(f.calls).toContainEqual(["simctl", "delete", id]);
  });

  it("treats stopping an app that already exited as done and keeps other failures", async () => {
    let name = "";
    let failure = {
      exitCode: 3,
      stdout: "",
      stderr: "Simulator device failed to terminate com.example.app.\nfound nothing to terminate\n",
    };
    const target = await createSystemIosSimulatorTarget({
      cwd: "/tmp",
      platform: "darwin",
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      run: async (_command, args) => {
        if (args[1] === "create") {
          name = args[2]!;
          return { exitCode: 0, stdout: id, stderr: "" };
        }
        if (args[1] === "terminate" || args[1] === "launch") return failure;
        return { exitCode: 0, stdout: args[1] === "list" ? devices(id, name) : "", stderr: "" };
      },
    });
    const operation = { signal: new AbortController().signal, timeoutMs: 1000 };
    const lease = await target.owner.acquire(id, operation);
    await expect(lease.terminate("com.example.app", operation)).resolves.toMatchObject({
      exitCode: 0,
    });
    // The same answer to a launch is still a failure.
    await expect(lease.launch("com.example.app", operation)).rejects.toMatchObject({
      code: "IOS_TARGET_COMMAND_FAILED",
    });
    failure = { exitCode: 164, stdout: "", stderr: "Invalid device" };
    await expect(lease.terminate("com.example.app", operation)).rejects.toMatchObject({
      code: "IOS_TARGET_COMMAND_FAILED",
    });
    await lease.release();
  });

  it("rejects foreign UUID and substitution", async () => {
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run: fixture().run,
    });
    await expect(
      target.owner.acquire(other, { signal: new AbortController().signal, timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: "IOS_TARGET_INVALID" });
    await target.dispose();
  });

  it("fails before command execution on non-Mac", async () => {
    let invoked = false;
    await expect(
      createSystemIosSimulatorTarget({
        runtime: "r",
        deviceType: "d",
        cwd: "/tmp",
        platform: "linux",
        run: async () => {
          invoked = true;
          return { exitCode: 0, stdout: id, stderr: "" };
        },
      }),
    ).rejects.toMatchObject({ code: "IOS_TARGET_UNSUPPORTED_HOST" });
    expect(invoked).toBe(false);
  });

  it("does not operate on an already-aborted acquire signal", async () => {
    const f = fixture();
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run: f.run,
    });
    const controller = new AbortController();
    controller.abort();
    await expect(
      target.owner.acquire(id, { signal: controller.signal, timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: "IOS_TARGET_CANCELED" });
    await target.dispose();
    expect(f.calls.filter((args) => args[1] === "create")).toHaveLength(1);
  });

  it("does not create on an already-aborted construction signal", async () => {
    const f = fixture();
    const controller = new AbortController();
    controller.abort();
    await expect(
      createSystemIosSimulatorTarget({
        runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
        deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
        cwd: "/tmp",
        platform: "darwin",
        signal: controller.signal,
        run: f.run,
      }),
    ).rejects.toMatchObject({ code: "IOS_TARGET_CANCELED" });
    expect(f.calls).toHaveLength(0);
  });

  it("rejects malformed simctl JSON", async () => {
    const f = fixture({
      run: async (_e, args) =>
        args[1] === "create"
          ? { exitCode: 0, stdout: `${id}\n`, stderr: "" }
          : { exitCode: 0, stdout: "{}", stderr: "" },
    });
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run: f.run,
    });
    await expect(
      target.owner.acquire(id, { signal: new AbortController().signal, timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: "IOS_TARGET_COMMAND_FAILED" });
    await target.dispose();
  });

  it("retains cleanup failure for retry", async () => {
    let deletes = 0;
    const f = fixture({
      run: async (_e, args) => {
        f.calls.push([...args]);
        if (args[1] === "create") return { exitCode: 0, stdout: `${id}\n`, stderr: "" };
        if (args[1] === "list") return { exitCode: 0, stdout: devices(), stderr: "" };
        if (args[1] === "delete" && deletes++ === 0)
          return { exitCode: 1, stdout: "", stderr: "SECRET" };
        return { exitCode: 0, stdout: "", stderr: "" };
      },
    });
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run: f.run,
    });
    await expect(target.dispose()).rejects.toMatchObject({ code: "IOS_TARGET_CLEANUP_FAILED" });
    await expect(target.dispose()).resolves.toBeUndefined();
  });

  it("deletes a UUID when creation is aborted after simctl returns", async () => {
    const controller = new AbortController();
    const calls: string[][] = [];
    let finish!: (value: { exitCode: number; stdout: string; stderr: string }) => void;
    const run: IosTargetRun = async (_e, args) => {
      calls.push([...args]);
      if (args[1] === "create")
        return new Promise((resolve) => {
          finish = resolve;
        });
      return { exitCode: 0, stdout: "", stderr: "" };
    };
    const pending = createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      signal: controller.signal,
      run,
    });
    finish({ exitCode: 0, stdout: `${id}\n`, stderr: "" });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "IOS_TARGET_CANCELED" });
    expect(calls).toContainEqual(["simctl", "delete", id]);
  });

  it("rejects operations after lease release", async () => {
    const f = fixture();
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run: f.run,
    });
    const lease = await target.owner.acquire(id, {
      signal: new AbortController().signal,
      timeoutMs: 1000,
    });
    await lease.release();
    await expect(
      lease.launch("com.example.app", { signal: new AbortController().signal, timeoutMs: 1000 }),
    ).rejects.toMatchObject({ code: "IOS_TARGET_INVALID" });
  });

  it("waits for a pending boot before disposing the owned UUID", async () => {
    let finishBoot!: (value: { exitCode: number; stdout: string; stderr: string }) => void;
    let createdName = "Amble-test";
    const f = fixture({
      run: async (_e, args) => {
        f.calls.push([...args]);
        if (args[1] === "create") {
          createdName = String(args[2]);
          return { exitCode: 0, stdout: `${id}\n`, stderr: "" };
        }
        if (args[1] === "list")
          return { exitCode: 0, stdout: devices(id, createdName), stderr: "" };
        if (args[1] === "boot")
          return new Promise((resolve) => {
            finishBoot = resolve;
          });
        return { exitCode: 0, stdout: "", stderr: "" };
      },
    });
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run: f.run,
    });
    const acquiring = target.owner.acquire(id, {
      signal: new AbortController().signal,
      timeoutMs: 1000,
    });
    await new Promise((resolve) => setImmediate(resolve));
    let disposed = false;
    const disposing = target.dispose().then(() => {
      disposed = true;
      return undefined;
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(disposed).toBe(false);
    finishBoot({ exitCode: 0, stdout: "", stderr: "" });
    await acquiring.catch(() => undefined);
    await disposing;
    expect(f.calls.some((args) => args[1] === "delete" && args[2] === id)).toBe(true);
  });

  it("rejects invalid timeout before simctl", async () => {
    let invoked = false;
    await expect(
      createSystemIosSimulatorTarget({
        runtime: "r",
        deviceType: "d",
        cwd: "/tmp",
        platform: "darwin",
        timeoutMs: 0,
        run: async () => {
          invoked = true;
          return { exitCode: 0, stdout: id, stderr: "" };
        },
      }),
    ).rejects.toBeInstanceOf(IosTargetError);
    expect(invoked).toBe(false);
  });
});

describe("a Simulator removed by something else", () => {
  it("counts as deleted", async () => {
    const f = fixture({
      run: async (_e, args) => {
        if (args[1] === "create") return { exitCode: 0, stdout: `${id}\n`, stderr: "" };
        if (args[1] === "list")
          return { exitCode: 0, stdout: JSON.stringify({ devices: {} }), stderr: "" };
        return { exitCode: 164, stdout: "", stderr: "Invalid device" };
      },
    });
    const target = await createSystemIosSimulatorTarget({
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
      cwd: "/tmp",
      platform: "darwin",
      run: f.run,
    });
    await expect(target.dispose()).resolves.toBeUndefined();
  });
});
