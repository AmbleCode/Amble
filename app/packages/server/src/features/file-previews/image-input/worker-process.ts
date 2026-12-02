import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { ImageInputError } from "./errors.js";
import { MAX_IMAGE_WIRE_BYTES, type InputImage } from "./preflight.js";

export interface ImageDecodeWorker {
  validate(images: readonly InputImage[], signal: AbortSignal): Promise<void>;
}

export interface NativeImageWorkerOptions {
  /** Host-owned build/test composition; never read from an image request. */
  helperPath?: string;
  workerPath?: string;
  executable?: string;
  electron?: boolean;
}

export class NativeImageWorker implements ImageDecodeWorker {
  private readonly pendingTeardowns = new Set<ChildProcessWithoutNullStreams>();
  constructor(private readonly options: NativeImageWorkerOptions = {}) {}

  async validate(images: readonly InputImage[], signal: AbortSignal): Promise<void> {
    if (signal.aborted) throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
    const supported =
      (process.platform === "win32" && process.arch === "x64") ||
      (process.platform === "darwin" && process.arch === "arm64");
    if (!supported) throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_UNSUPPORTED");
    if (this.pendingTeardowns.size) throw new ImageInputError("IMAGE_ATTACHMENT_CHECKER_FAILED");
    const source = fileURLToPath(new URL(".", import.meta.url));
    const feature = import.meta.url.endsWith(".ts")
      ? path.resolve(source, "../../../../dist/server/features/file-previews/image-input")
      : source;
    const nativeEntry =
      process.platform === "darwin"
        ? "native/macos/ImageInputHost"
        : "native/windows/ImageInputHost.exe";
    const helper = (this.options.helperPath ?? path.join(feature, nativeEntry)).replace(
      /([\\/])app\.asar([\\/])/,
      "$1app.asar.unpacked$2",
    );
    const entry = this.options.workerPath ?? path.join(feature, "worker.js");
    try {
      await Promise.all([access(helper), access(entry)]);
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
      throw new ImageInputError(
        missing ? "IMAGE_ATTACHMENT_CHECKER_MISSING" : "IMAGE_ATTACHMENT_CHECKER_FAILED",
      );
    }
    if (signal.aborted) throw new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
    const frame = JSON.stringify(images);
    if (Buffer.byteLength(frame) > MAX_IMAGE_WIRE_BYTES)
      throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
    if (this.pendingTeardowns.size) throw new ImageInputError("IMAGE_ATTACHMENT_CHECKER_FAILED");
    await this.run(helper, entry, frame, signal);
  }

  private run(helper: string, entry: string, frame: string, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      let child: ChildProcessWithoutNullStreams;
      let output = "";
      let outputBytes = 0;
      let errorBytes = 0;
      let failed = false;
      let settled = false;
      let exited = false;
      const finish = (
        code?:
          | "IMAGE_ATTACHMENT_INVALID"
          | "IMAGE_ATTACHMENT_CHECKER_FAILED"
          | "IMAGE_ATTACHMENT_VALIDATION_CANCELED",
      ) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        clearTimeout(killDeadline);
        signal.removeEventListener("abort", cancel);
        child.stdin.destroy();
        if (code) reject(new ImageInputError(code));
        else resolve();
      };
      const cancel = () => {
        child.stdin.destroy();
      };
      // The native supervisor owns the 10s deadline and checked 5s teardown.
      // Parent watchdog is failure containment, never evidence of a valid decode.
      const deadline = setTimeout(() => {
        failed = true;
        child.stdin.destroy();
        child.kill();
      }, 16000);
      const killDeadline = setTimeout(() => {
        if (!exited) this.pendingTeardowns.add(child);
        child.stdout.destroy();
        child.stderr.destroy();
        finish("IMAGE_ATTACHMENT_CHECKER_FAILED");
      }, 21000);
      try {
        child = spawn(
          helper,
          [
            this.options.executable ?? process.execPath,
            entry,
            (this.options.electron ?? Boolean(process.versions.electron)) ? "electron" : "node",
          ],
          {
            windowsHide: true,
            stdio: ["pipe", "pipe", "pipe"],
            env: process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {},
            cwd: path.dirname(helper),
          },
        );
      } catch {
        clearTimeout(deadline);
        clearTimeout(killDeadline);
        reject(new ImageInputError("IMAGE_ATTACHMENT_CHECKER_FAILED"));
        return;
      }
      child.stdout.on("data", (chunk: Buffer) => {
        outputBytes += chunk.length;
        if (outputBytes > 4096) {
          failed = true;
          cancel();
          return;
        }
        output += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        errorBytes += chunk.length;
        if (errorBytes > 4096) {
          failed = true;
          cancel();
        }
      });
      child.stdin.on("error", () => {
        failed = true;
      });
      child.on("error", () => {
        failed = true;
      });
      // Exit confirms supervisor death independently of delayed stdio close.
      // Keep each outstanding teardown owned until that exact child exits.
      child.once("exit", () => {
        exited = true;
        clearTimeout(deadline);
        this.pendingTeardowns.delete(child);
      });
      child.once("close", (code) => {
        exited = true;
        this.pendingTeardowns.delete(child);
        if (signal.aborted) {
          finish("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
          return;
        }
        const result = output.trim();
        if (!failed && code === 0 && result === '{"status":"valid"}') finish();
        else if (!failed && code === 1 && result === '{"status":"invalid"}')
          finish("IMAGE_ATTACHMENT_INVALID");
        else finish("IMAGE_ATTACHMENT_CHECKER_FAILED");
      });
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
      else child.stdin.write(frame + "\n");
    });
  }
}
