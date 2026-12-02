import { expect, test, vi } from "vitest";
import { createSystemWatchSimulatorTarget } from "./watch-target.js";

function fixture() {
  const phoneId = "11111111-1111-4111-8111-111111111111";
  const watchId = "22222222-2222-4222-8222-222222222222";
  const order: string[] = [];
  const target = (id: string) => ({
    simulatorId: id,
    verifyOwnedTarget: vi.fn(async () => true),
    dispose: vi.fn(async () => {
      order.push(`delete:${id}`);
    }),
    owner: {
      acquire: vi.fn(async () => {
        order.push(`boot:${id}`);
        return {
          simulatorId: id,
          install: vi.fn(),
          launch: vi.fn(),
          terminate: vi.fn(),
          release: vi.fn(async () => {
            order.push(`release:${id}`);
          }),
        };
      }),
    },
  });
  const phone = target(phoneId);
  const watch = target(watchId);
  const targetFactory = vi.fn().mockResolvedValueOnce(phone).mockResolvedValueOnce(watch);
  const run = vi.fn(async () => ({ exitCode: 0, stdout: "pair-id", stderr: "" }));
  const options = {
    runtime: "com.apple.CoreSimulator.SimRuntime.watchOS-27-0",
    deviceType: "com.apple.CoreSimulator.SimDeviceType.Apple-Watch-Series-11-46mm",
    companion: {
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-17",
    },
    cwd: process.cwd(),
    platform: "darwin" as const,
    targetFactory,
    run,
  };
  return { options, phone, watch, run, order };
}

test("pairs only newly owned devices and boots the phone before the Watch", async () => {
  const f = fixture();
  const target = await createSystemWatchSimulatorTarget(f.options);
  expect(f.run).toHaveBeenCalledWith(
    "xcrun",
    ["simctl", "pair", f.watch.simulatorId, f.phone.simulatorId],
    expect.anything(),
  );
  const lease = await target.owner.acquire(target.simulatorId, {
    signal: new AbortController().signal,
    timeoutMs: 30_000,
  });
  expect(f.order).toEqual([`boot:${f.phone.simulatorId}`, `boot:${f.watch.simulatorId}`]);
  expect(await target.verifyOwnedTarget(new AbortController().signal)).toBe(true);
  f.phone.verifyOwnedTarget.mockResolvedValue(false);
  expect(await target.verifyOwnedTarget(new AbortController().signal)).toBe(false);
  await expect(
    target.owner.acquire("some-other-device", {
      signal: new AbortController().signal,
      timeoutMs: 30_000,
    }),
  ).rejects.toThrow("IOS_TARGET_INVALID");
  await lease.release();
  expect(f.order.slice(2).sort()).toEqual(
    [`release:${f.phone.simulatorId}`, `release:${f.watch.simulatorId}`].sort(),
  );
});
test("cleans both owned devices if pairing or Watch startup fails", async () => {
  const f = fixture();
  f.run.mockResolvedValue({ exitCode: 1, stdout: "", stderr: "unavailable pair" });
  await expect(createSystemWatchSimulatorTarget(f.options)).rejects.toThrow(
    "IOS_TARGET_COMMAND_FAILED",
  );
  expect(f.phone.dispose).toHaveBeenCalledOnce();
  expect(f.watch.dispose).toHaveBeenCalledOnce();
  const boot = fixture();
  boot.watch.owner.acquire.mockRejectedValue(new Error("boot failed"));
  const target = await createSystemWatchSimulatorTarget(boot.options);
  await expect(
    target.owner.acquire(target.simulatorId, {
      signal: new AbortController().signal,
      timeoutMs: 30_000,
    }),
  ).rejects.toThrow("boot failed");
  expect(boot.phone.owner.acquire).toHaveBeenCalledOnce();
  expect(boot.watch.dispose).toHaveBeenCalledOnce();
});
test("denies mismatched simulator families before allocating resources", async () => {
  const f = fixture();
  await expect(
    createSystemWatchSimulatorTarget({ ...f.options, runtime: f.options.companion.runtime }),
  ).rejects.toThrow("IOS_TARGET_INVALID");
  expect(f.options.targetFactory).not.toHaveBeenCalled();
  expect(f.run).not.toHaveBeenCalled();
});
