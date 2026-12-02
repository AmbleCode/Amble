import { execFile } from "node:child_process";
import { access, opendir } from "node:fs/promises";
import { promisify } from "node:util";
import type { NativeHostOperations } from "./types.js";

const execFileAsync = promisify(execFile);
const MAX_COMMAND_OUTPUT_BYTES = 256 * 1024;

export function createSystemNativeHostOperations(): NativeHostOperations {
  return {
    platform: process.platform,
    toolchainPaths: {
      ...(process.env.JAVA_HOME ? { javaHome: process.env.JAVA_HOME } : {}),
      ...(process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
        ? { androidSdkRoot: process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT }
        : {}),
    },
    async exists(filePath) {
      try {
        await access(filePath);
        return true;
      } catch {
        return false;
      }
    },
    async listDirectories(directory) {
      const names: string[] = [];
      try {
        let count = 0;
        for await (const entry of await opendir(directory)) {
          if (++count > 512) return [];
          if (entry.isDirectory() && !entry.isSymbolicLink()) names.push(entry.name);
        }
        return names;
      } catch {
        return [];
      }
    },
    async run(executable, args, options) {
      try {
        const result = await execFileAsync(executable, [...args], {
          encoding: "utf8",
          timeout: options?.timeoutMs ?? 5000,
          maxBuffer: MAX_COMMAND_OUTPUT_BYTES,
          windowsHide: true,
        });
        return { exitCode: 0, stdout: result.stdout, stderr: result.stderr };
      } catch (error) {
        const result = error as {
          code?: string | number;
          stdout?: string;
          stderr?: string;
          killed?: boolean;
        };
        return {
          exitCode: typeof result.code === "number" ? result.code : 1,
          stdout: result.stdout ?? "",
          stderr: result.stderr ?? (result.killed ? "Command timed out" : "Command unavailable"),
        };
      }
    },
  };
}
