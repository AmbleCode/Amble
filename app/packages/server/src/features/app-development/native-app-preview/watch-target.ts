import {
  createSystemIosSimulatorTarget,
  type IosSystemSimulatorTargetOptions,
} from "./ios-target.js";
import { runNativeCommand } from "./command.js";
import type { IosSimulatorLease } from "./ios-adapter.js";

// Both devices belong to this preview. No existing user pair is selected or changed.
export async function createSystemWatchSimulatorTarget(
  options: IosSystemSimulatorTargetOptions & {
    companion: { runtime: string; deviceType: string };
    targetFactory?: typeof createSystemIosSimulatorTarget;
  },
) {
  if (
    !options.runtime.startsWith("com.apple.CoreSimulator.SimRuntime.watchOS-") ||
    !options.deviceType.startsWith("com.apple.CoreSimulator.SimDeviceType.Apple-Watch-") ||
    !options.companion.runtime.startsWith("com.apple.CoreSimulator.SimRuntime.iOS-") ||
    !options.companion.deviceType.startsWith("com.apple.CoreSimulator.SimDeviceType.iPhone-")
  )
    throw new Error("IOS_TARGET_INVALID");
  const create = options.targetFactory ?? createSystemIosSimulatorTarget;
  const phone = await create({ ...options, ...options.companion });
  let watch: Awaited<ReturnType<typeof create>> | undefined;
  let phoneLease: IosSimulatorLease | undefined;
  let watchLease: IosSimulatorLease | undefined;
  const dispose = async () => {
    // Deleting the owned Watch also removes its pairing; never unpair arbitrary IDs.
    const results = await Promise.allSettled([
      watchLease ? watchLease.release() : watch?.dispose(),
      phoneLease ? phoneLease.release() : phone.dispose(),
    ]);
    const failed = results.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
  };
  try {
    watch = await create(options);
    const run = options.run ?? runNativeCommand;
    const signal = options.signal ?? new AbortController().signal;
    if (signal.aborted) throw new Error("IOS_TARGET_CANCELED");
    const paired = await run("xcrun", ["simctl", "pair", watch.simulatorId, phone.simulatorId], {
      cwd: options.cwd,
      env: options.env ?? {},
      signal,
      timeoutMs: options.timeoutMs ?? 30_000,
      maxOutputBytes: 256 * 1024,
    });
    if (paired.exitCode !== 0 || signal.aborted) throw new Error("IOS_TARGET_COMMAND_FAILED");
    const target = watch;
    let acquired = false;
    return {
      simulatorId: target.simulatorId,
      verifyOwnedTarget: async (verificationSignal: AbortSignal) =>
        (await phone.verifyOwnedTarget(verificationSignal)) &&
        (await target.verifyOwnedTarget(verificationSignal)),
      owner: {
        async acquire(id: string, acquisition: { signal: AbortSignal; timeoutMs: number }) {
          if (acquired || id !== target.simulatorId) throw new Error("IOS_TARGET_INVALID");
          acquired = true;
          try {
            phoneLease = await phone.owner.acquire(phone.simulatorId, acquisition);
            watchLease = await target.owner.acquire(id, acquisition);
            return { ...watchLease, release: dispose };
          } catch (error) {
            await dispose();
            throw error;
          }
        },
      },
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
