import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";
import type { AndroidInteractionTarget } from "./android-interaction.js";
import type { NativeInteractionSession } from "./interaction.js";
import { createAndroidVideoAccessUnitAssembler } from "./android-video-access-units.js";
export { createAndroidVideoAccessUnitAssembler } from "./android-video-access-units.js";
export type { AndroidVideoAccessUnit } from "./android-video-access-units.js";

const MAX_NAL_BYTES = 4 * 1024 * 1024;

/** Typed decoder source; callers restart admission after end/rotation rather than
 * silently reusing a lease for a changed recording. No guessed guest timestamps.
 */
export async function startAndroidNativeVideoAccessUnits(
  input: Omit<Parameters<typeof startAndroidNativeVideo>[0], "deliver"> & {
    viewport: { width: number; height: number };
    deliver(
      unit: import("./android-video-access-units.js").AndroidVideoAccessUnit,
      signal: AbortSignal,
    ): Promise<void>;
  },
) {
  const assembler = createAndroidVideoAccessUnitAssembler(input.viewport);
  const deliver = input.deliver;
  return startAndroidNativeVideo({
    ...input,
    deliver: async (packet, signal) => {
      for (const unit of assembler.push(packet)) {
        if (signal.aborted) return;
        input.session.assertAuthorized("frame");
        await deliver(unit, signal);
      }
    },
  });
}

export interface AndroidVideoPacket {
  readonly codec: "h264";
  readonly format: "annex-b";
  /** One complete NAL including its start code, not necessarily a whole frame. */
  readonly bytes: Uint8Array;
  readonly nalType: number;
  readonly sequence: number;
}

function invalid(): never {
  throw new Error("NATIVE_FRAME_INVALID");
}
function startCode(bytes: Buffer, from = 0): number {
  for (let i = from; i + 2 < bytes.length; i++) {
    if (
      bytes[i] === 0 &&
      bytes[i + 1] === 0 &&
      (bytes[i + 2] === 1 || (bytes[i + 2] === 0 && bytes[i + 3] === 1))
    )
      return i;
  }
  return -1;
}

/** Bounded incremental parser. Never forwards a partial NAL or tool output. */
export function createAndroidVideoNalParser() {
  let pending = Buffer.alloc(0);
  let sequence = 0;
  function packet(bytes: Buffer): AndroidVideoPacket {
    const prefix = bytes[2] === 1 ? 3 : 4;
    if (bytes.length <= prefix || bytes.length > MAX_NAL_BYTES || bytes[prefix]! & 0x80) invalid();
    const nalType = bytes[prefix]! & 0x1f;
    if (nalType < 1 || nalType > 23) invalid();
    return {
      codec: "h264",
      format: "annex-b",
      bytes: new Uint8Array(bytes),
      nalType,
      sequence: sequence++,
    };
  }
  return {
    push(chunk: Uint8Array): AndroidVideoPacket[] {
      if (chunk.byteLength > 1024 * 1024 || pending.length + chunk.byteLength > MAX_NAL_BYTES)
        throw new Error("NATIVE_FRAME_TOO_LARGE");
      pending = Buffer.concat([pending, chunk]);
      const first = startCode(pending);
      if (first > 0 || (first < 0 && pending.length > 3)) invalid();
      if (first < 0) return [];
      const packets: AndroidVideoPacket[] = [];
      let next = startCode(pending, pending[2] === 1 ? 3 : 4);
      while (next >= 0) {
        packets.push(packet(pending.subarray(0, next)));
        pending = pending.subarray(next);
        next = startCode(pending, pending[2] === 1 ? 3 : 4);
      }
      return packets;
    },
    finish(): AndroidVideoPacket[] {
      if (!pending.length) return [];
      if (startCode(pending) !== 0) invalid();
      const last = packet(pending);
      pending = Buffer.alloc(0);
      return [last];
    },
  };
}

/** Experimental encoded source; no remote endpoint and no PNG conversion.
 * The caller owns a dedicated native session and an explicitly leased emulator.
 * The recorder is bounded to 180 seconds even if guest process cleanup cannot be
 * confirmed after the host adb connection exits. Rotation requires a fresh source.
 */
export async function startAndroidNativeVideo(input: {
  target: AndroidInteractionTarget;
  session: NativeInteractionSession;
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Host-resolved SDK executable, never a project/request executable. */
  adbExecutable: string;
  deliver(packet: AndroidVideoPacket, signal: AbortSignal): Promise<void>;
  spawn?: typeof spawnOwnedPipedProcess;
}): Promise<{ stop(): void; done: Promise<void> }> {
  const { session, target } = input;
  const serial = target.serial;
  const verifyOwnedTarget = target.verifyOwnedTarget.bind(target);
  const deliverPacket = input.deliver;
  if (
    !/^emulator-[0-9]{1,5}$/.test(serial) ||
    !input.adbExecutable ||
    input.adbExecutable.includes("\0") ||
    input.adbExecutable.includes("\r") ||
    input.adbExecutable.includes("\n") ||
    /\.(bat|cmd)$/i.test(input.adbExecutable)
  )
    throw new Error("NATIVE_INPUT_INVALID");
  session.assertAuthorized("frame");
  if (!(await verifyOwnedTarget(session.signal))) throw new Error("PREVIEW_ACCESS_DENIED");
  session.assertAuthorized("frame");
  const child = (input.spawn ?? spawnOwnedPipedProcess)(
    input.adbExecutable,
    [
      "-s",
      serial,
      "exec-out",
      "screenrecord",
      "--output-format=h264",
      "--bit-rate",
      "4000000",
      "--time-limit",
      "180",
      "-",
    ],
    { cwd: input.cwd, env: { ...input.env } },
  );
  const controller = new AbortController();
  let cleanup: Promise<void> | undefined;
  let failure: Error | undefined;
  const stop = () => {
    controller.abort();
    cleanup ??= child.stop();
    // Retain rejection for the final cleanup barrier without an unhandled promise.
    void cleanup.catch(() => {});
  };
  session.signal.addEventListener("abort", stop, { once: true });
  if (session.signal.aborted) stop();
  const onError = () => {
    failure = new Error("NATIVE_COMMAND_FAILED");
    stop();
  };
  child.on("error", onError);
  const onExit = (code: number | null) => {
    if (code !== 0 && !controller.signal.aborted) {
      failure = new Error("NATIVE_COMMAND_FAILED");
      stop();
    }
  };
  child.on("exit", onExit);
  let stderrBytes = 0;
  const onStderr = (chunk: Buffer) => {
    stderrBytes += chunk.byteLength;
    if (stderrBytes > 64 * 1024) {
      failure = new Error("NATIVE_COMMAND_OUTPUT_LIMIT");
      stop();
    }
  };
  child.stderr.on("data", onStderr);
  let checking = false;
  const guard = setInterval(() => {
    if (checking || controller.signal.aborted) return;
    checking = true;
    void (async () => {
      session.assertAuthorized("frame");
      if (!(await verifyOwnedTarget(controller.signal))) throw new Error("PREVIEW_ACCESS_DENIED");
      session.assertAuthorized("frame");
    })()
      .catch(() => {
        failure = new Error("PREVIEW_ACCESS_DENIED");
        stop();
      })
      .finally(() => {
        checking = false;
      });
  }, 100);
  guard.unref();
  const deadline = setTimeout(stop, 180_000);
  const parser = createAndroidVideoNalParser();
  const deliver = async (packet: AndroidVideoPacket) => {
    if (controller.signal.aborted) return;
    session.assertAuthorized("frame");
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(new Error("NATIVE_COMMAND_CANCELLED"));
      controller.signal.addEventListener("abort", abort, { once: true });
      Promise.resolve()
        .then(() => {
          if (controller.signal.aborted) throw new Error("NATIVE_COMMAND_CANCELLED");
          session.assertAuthorized("frame");
          return deliverPacket(packet, controller.signal);
        })
        .then(resolve, reject)
        .finally(() => controller.signal.removeEventListener("abort", abort));
      if (controller.signal.aborted) abort();
    });
    session.assertAuthorized("frame");
  };
  const done = (async () => {
    let settledFailure: unknown = null;
    try {
      for await (const chunk of child.stdout) {
        if (controller.signal.aborted) break;
        for (const packet of parser.push(chunk)) await deliver(packet);
      }
      if (!controller.signal.aborted) {
        for (const packet of parser.finish()) await deliver(packet);
        if (child.exitCode !== 0) throw new Error("NATIVE_COMMAND_FAILED");
      }
      if (failure) throw failure;
    } catch (error) {
      if (failure) settledFailure = failure;
      else if (!controller.signal.aborted) settledFailure = error;
    } finally {
      clearInterval(guard);
      clearTimeout(deadline);
      session.signal.removeEventListener("abort", stop);
      stop();
      child.off("error", onError);
      child.off("exit", onExit);
      child.stderr.off("data", onStderr);
      let cleanupFailure: unknown = null;
      try {
        await cleanup;
      } catch {
        cleanupFailure = new Error("NATIVE_COMMAND_CLEANUP_FAILED");
      }
      session.stop("NATIVE_SESSION_CLOSED");
      if (cleanupFailure) settledFailure = cleanupFailure;
    }
    if (settledFailure) throw settledFailure;
  })();
  return { stop, done };
}
