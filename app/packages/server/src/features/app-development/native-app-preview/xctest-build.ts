import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, opendir, realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { runNativeCommand } from "./command.js";
import { nativeToolEnvironment } from "./environment.js";
import type { NativeCommandResult } from "./types.js";
import { stageXCTestSource, XCTEST_SOURCE_FILES } from "./xctest-source.js";

const MAX_SOURCE_BYTES = 512 * 1024;
const MAX_COMMAND_OUTPUT = 4 * 1024 * 1024;
const BUILD_TIMEOUT_MS = 5 * 60_000;

export interface XCTestBuildResult {
  root: string;
  testRunPath: string;
}
export interface XCTestBuildFilesystem {
  realpath(filePath: string): Promise<string>;
  readFile(filePath: string, maxBytes: number): Promise<Buffer | string>;
  list(
    directory: string,
  ): Promise<readonly { name: string; isDirectory: boolean; isSymbolicLink: boolean }[]>;
}
export interface XCTestBuildOptions {
  managedRoot: string;
  environment: NodeJS.ProcessEnv;
  sourceRoot?: string;
  platform?: NodeJS.Platform;
  architecture?: string;
  filesystem?: XCTestBuildFilesystem;
  run?: typeof runNativeCommand;
}

function defaultFilesystem(): XCTestBuildFilesystem {
  return {
    realpath,
    readFile: async (filePath, maxBytes) => {
      const handle = await open(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > maxBytes) throw new Error("IOS_XCTEST_SOURCE_TOO_LARGE");
        const size = stat.size;
        const value = Buffer.alloc(size);
        let offset = 0;
        while (offset < size) {
          const result = await handle.read(value, offset, size - offset, offset);
          if (!result.bytesRead) throw new Error("IOS_XCTEST_SOURCE_READ_FAILED");
          offset += result.bytesRead;
        }
        return value;
      } finally {
        await handle.close().catch(() => undefined);
      }
    },
    list: async (directory) => {
      const entries = [];
      const handle = await opendir(directory);
      try {
        for await (const entry of handle) {
          if (entries.length >= 65) throw new Error("IOS_XCTEST_BUILD_INVALID");
          entries.push({
            name: entry.name,
            isDirectory: entry.isDirectory(),
            isSymbolicLink: entry.isSymbolicLink(),
          });
        }
      } finally {
        await handle.close().catch(() => undefined);
      }
      return entries;
    },
  };
}
function fixedError(code: string): Error {
  return new Error(code);
}
function assertAbort(signal: AbortSignal): void {
  if (signal.aborted) throw fixedError("IOS_XCTEST_CANCELLED");
}
function within(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative === "" ||
    (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative))
  );
}
function xcodeVersion(stdout: string): string {
  const match = /^Xcode\s+([0-9]+(?:\.[0-9]+){0,3})$/mu.exec(stdout.trim());
  if (!match || Buffer.byteLength(stdout) > 64 * 1024)
    throw fixedError("IOS_XCTEST_TOOLCHAIN_INVALID");
  return stdout.trim();
}
async function waitForTurn(previous: Promise<void>, signal: AbortSignal): Promise<void> {
  assertAbort(signal);
  let onAbort!: () => void;
  const canceled = new Promise<never>((_, reject) => {
    onAbort = () => reject(fixedError("IOS_XCTEST_CANCELLED"));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    await Promise.race([previous, canceled]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export type XCTestFamily = "ios" | "watchos";
const SIMULATORS = {
  ios: { sdk: "iphonesimulator", destination: "generic/platform=iOS Simulator" },
  watchos: { sdk: "watchsimulator", destination: "generic/platform=watchOS Simulator" },
};

export function createXCTestBuildFactory(options: XCTestBuildOptions): {
  prepare(signal: AbortSignal, family?: XCTestFamily): Promise<XCTestBuildResult>;
} {
  const platform = options.platform ?? process.platform;
  const architecture = options.architecture ?? process.arch;
  const sourceRoot = path.resolve(
    options.sourceRoot ?? fileURLToPath(new URL("./native/xctest-preview", import.meta.url)),
  );
  const managedRoot = path.resolve(options.managedRoot);
  const environment = nativeToolEnvironment(options.environment);
  const fs = options.filesystem ?? defaultFilesystem();
  const run = options.run ?? runNativeCommand;
  let queue = Promise.resolve();
  return {
    async prepare(signal, family = "ios") {
      if (platform !== "darwin") throw fixedError("IOS_XCTEST_UNSUPPORTED_HOST");
      const previous = queue;
      let release!: () => void;
      const ownTurn = new Promise<void>((resolve) => {
        release = resolve;
      });
      queue = previous.then(() => ownTurn);
      try {
        await waitForTurn(previous, signal);
        assertAbort(signal);
        const canonicalSource = await fs.realpath(sourceRoot);
        const sourceBytes: Buffer[] = [];
        for (const relative of XCTEST_SOURCE_FILES) {
          const expected = path.join(canonicalSource, relative);
          const canonical = await fs.realpath(expected);
          if (canonical !== expected || !within(canonicalSource, canonical))
            throw fixedError("IOS_XCTEST_SOURCE_ESCAPE");
          const value = await fs.readFile(canonical, MAX_SOURCE_BYTES);
          const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value, "utf8");
          if (bytes.byteLength > MAX_SOURCE_BYTES) throw fixedError("IOS_XCTEST_SOURCE_TOO_LARGE");
          sourceBytes.push(bytes);
        }
        assertAbort(signal);
        await mkdir(managedRoot, { recursive: true, mode: 0o700 });
        const canonicalManaged = await fs.realpath(managedRoot);
        const versionResult: NativeCommandResult = await run("xcodebuild", ["-version"], {
          cwd: canonicalManaged,
          env: environment,
          signal,
          timeoutMs: 30_000,
          maxOutputBytes: 64 * 1024,
        });
        if (versionResult.exitCode !== 0) throw fixedError("IOS_XCTEST_TOOLCHAIN_INVALID");
        const version = xcodeVersion(versionResult.stdout);
        const digest = createHash("sha256")
          .update("amble-xctest-preview-v1\0")
          .update(version)
          .update("\0")
          .update(architecture)
          .update(family === "ios" ? "" : `\0${family}`);
        for (const bytes of sourceBytes) digest.update("\0").update(bytes);
        const namespace = digest.digest("hex");
        const buildRoot = path.join(canonicalManaged, namespace);
        await mkdir(buildRoot, { recursive: true });
        const canonicalBuild = await fs.realpath(buildRoot);
        if (!within(canonicalManaged, canonicalBuild)) throw fixedError("IOS_XCTEST_BUILD_ESCAPE");
        assertAbort(signal);
        const stagedSource = await stageXCTestSource(canonicalBuild, sourceBytes, signal);
        const build = await run(
          "xcodebuild",
          [
            "-quiet",
            "build-for-testing",
            "-project",
            path.join(stagedSource, "AmblePreview.xcodeproj"),
            "-scheme",
            "AmblePreview",
            "-sdk",
            SIMULATORS[family].sdk,
            "-destination",
            SIMULATORS[family].destination,
            "-derivedDataPath",
            canonicalBuild,
          ],
          {
            cwd: stagedSource,
            env: environment,
            signal,
            timeoutMs: BUILD_TIMEOUT_MS,
            maxOutputBytes: MAX_COMMAND_OUTPUT,
          },
        );
        assertAbort(signal);
        if (build.exitCode !== 0) throw fixedError("IOS_XCTEST_BUILD_FAILED");
        const matches: string[] = [];
        const visit = async (directory: string): Promise<void> => {
          const entries = await fs.list(directory);
          if (entries.length > 64) throw fixedError("IOS_XCTEST_BUILD_INVALID");
          for (const entry of entries) {
            const candidate = path.join(directory, entry.name);
            if (!entry.isDirectory && /^AmblePreview[^/]*\.xctestrun$/u.test(entry.name)) {
              if (entry.isSymbolicLink) throw fixedError("IOS_XCTEST_BUILD_ESCAPE");
              const canonical = await fs.realpath(candidate);
              if (canonical !== candidate || !within(canonicalBuild, canonical))
                throw fixedError("IOS_XCTEST_BUILD_ESCAPE");
              matches.push(canonical);
            }
          }
        };
        await visit(path.join(canonicalBuild, "Build", "Products"));
        if (matches.length !== 1) throw fixedError("IOS_XCTEST_BUILD_INVALID");
        return { root: canonicalBuild, testRunPath: matches[0]! };
      } finally {
        release();
      }
    },
  };
}
