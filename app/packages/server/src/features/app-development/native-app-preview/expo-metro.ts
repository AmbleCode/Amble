import { createServer } from "node:net";
import { spawnOwnedPipedProcess } from "../../../utils/project-process.js";

// React Native's default debug builds use 8081. A host lease prevents attaching
// another workspace's app to an already running Metro server.
let leased = false;
const STATUS = new TextEncoder().encode("packager-status:running");

/** A probe never retains an unbounded response from an occupied loopback port. */
async function isMetroReady(response: Response): Promise<boolean> {
  const reader = response.body?.getReader();
  if (!reader) return false;
  let offset = 0;
  try {
    if (!response.ok) return false;
    while (true) {
      const { done, value } = await reader.read();
      if (done) return offset === STATUS.length;
      if (value.byteLength > STATUS.length - offset) return false;
      for (const byte of value) {
        if (byte !== STATUS[offset++]) return false;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export async function startExpoMetro(
  input: {
    root: string;
    cli: string;
    environment: NodeJS.ProcessEnv;
    signal: AbortSignal;
    authorize(): boolean;
  },
  spawn = spawnOwnedPipedProcess,
) {
  const allowed = (signal = input.signal) => {
    if (signal.aborted || input.signal.aborted || !input.authorize())
      throw new Error("NATIVE_TARGET_DENIED");
  };
  allowed();
  if (leased) throw new Error("NATIVE_PREVIEW_BUSY");
  leased = true;
  const controller = new AbortController();
  let child: ReturnType<typeof spawn> | undefined;
  let stopping: Promise<void> | undefined;
  let replacement: Promise<void> | undefined;
  const stopChild = async () => {
    const owned = child;
    if (!owned) return;
    owned.off("exit", abort);
    owned.off("error", abort);
    await owned.stop();
    if (child === owned) child = undefined;
  };
  const stop = (): Promise<void> => {
    controller.abort();
    input.signal.removeEventListener("abort", abort);
    return (stopping ??= Promise.resolve()
      .then(async () => {
        await replacement?.catch(() => {});
        // Cleanup failure keeps the host lease; a different project must never reuse it.
        await stopChild();
        leased = false;
        return undefined;
      })
      .catch((error) => {
        stopping = undefined;
        throw error;
      }));
  };
  const abort = () => {
    void stop().catch(() => {});
  };
  const open = async (signal: AbortSignal) => {
    allowed(signal);
    if (controller.signal.aborted) throw new Error("NATIVE_PREVIEW_FAILED");
    await new Promise<void>((resolve, reject) => {
      const server = createServer();
      server.once("error", () => reject(new Error("NATIVE_PREVIEW_BUSY")));
      server.listen({ host: "127.0.0.1", port: 8081, exclusive: true }, () => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    });
    allowed(signal);
    if (controller.signal.aborted) throw new Error("NATIVE_PREVIEW_FAILED");
    child = spawn(process.execPath, [input.cli, "start", "--localhost", "--port", "8081"], {
      cwd: input.root,
      env: { ...input.environment, CI: "1", EXPO_NO_TELEMETRY: "1" },
    });
    child.stdout.on("data", () => {});
    child.stderr.on("data", () => {});
    child.once("exit", abort);
    child.once("error", abort);
    const deadline = Date.now() + 60_000;
    while (Date.now() < deadline) {
      allowed(signal);
      if (controller.signal.aborted) throw new Error("NATIVE_PREVIEW_FAILED");
      let ready = false;
      try {
        ready = await isMetroReady(
          await fetch("http://127.0.0.1:8081/status", {
            signal: AbortSignal.any([
              signal,
              input.signal,
              controller.signal,
              AbortSignal.timeout(1000),
            ]),
          }),
        );
      } catch {
        /* Connection refusal is expected while the owned packager prepares. */
      }
      if (ready) {
        allowed(signal);
        if (controller.signal.aborted) throw new Error("NATIVE_PREVIEW_FAILED");
        return;
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 200);
        timer.unref?.();
      });
    }
    throw new Error("NATIVE_PREVIEW_FAILED");
  };
  input.signal.addEventListener("abort", abort, { once: true });
  try {
    await open(input.signal);
    return {
      signal: controller.signal,
      stop,
      restart(signal: AbortSignal): Promise<void> {
        allowed(signal);
        if (stopping || controller.signal.aborted)
          return Promise.reject(new Error("NATIVE_PREVIEW_FAILED"));
        return (replacement ??= Promise.resolve()
          .then(async () => {
            await stopChild();
            await open(signal);
            return undefined;
          })
          .catch((error) => {
            controller.abort();
            throw error;
          })
          .finally(() => {
            replacement = undefined;
            if (controller.signal.aborted) void stop().catch(() => {});
          }));
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
