import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { realpath } from "node:fs/promises";
import {
  prepareConfiguredNativeBuildStorage,
  createConfiguredNativeArtifactExportStorage,
  type NativeBuildStorageContext,
} from "../native-artifact-export/index.js";
import { runNativeCommand } from "../../app-development/native-app-preview/index.js";

export function createFlutterStorageEnvironment(options: {
  directory: string;
  environment: NodeJS.ProcessEnv;
  homeDir?: string;
  createStorage?: typeof createConfiguredNativeArtifactExportStorage;
}) {
  return async (context: NativeBuildStorageContext): Promise<NodeJS.ProcessEnv> => {
    if (context.signal.aborted || !context.current() || !(await context.authorize()))
      throw new Error("NATIVE_TARGET_DENIED");
    const storage = await (options.createStorage ?? createConfiguredNativeArtifactExportStorage)({
      directory: options.directory,
      homeDir: options.homeDir ?? os.homedir(),
      check: async (executable, args, checkContext) => {
        const result = await runNativeCommand(executable, args, {
          cwd: checkContext.workspace.root,
          env: options.environment,
          signal: checkContext.signal,
          timeoutMs: 10000,
          maxOutputBytes: 65536,
        });
        if (result.exitCode !== 0) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
        return result.stdout;
      },
    });
    if ((await storage.inspect(context)).status !== "ready")
      throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    const inspected = await storage.inspectionOptions?.(context);
    const allowed = await context.authorize();
    if (!allowed || context.signal.aborted || !context.current())
      throw new Error("NATIVE_TARGET_DENIED");
    return inspected?.env ?? {};
  };
}

/** The existing host policy supplies real paths and the installed launcher. */
export function createFlutterBuildStorage(options: {
  directory: string;
  environment: NodeJS.ProcessEnv;
  homeDir?: string;
  prepare?: typeof prepareConfiguredNativeBuildStorage;
}) {
  return async (input: {
    root: string;
    managedRoot: string;
    signal: AbortSignal;
    authorize(): boolean;
  }) => {
    const current = () => !input.signal.aborted && input.authorize();
    if (!current()) throw new Error("NATIVE_TARGET_DENIED");
    const context = {
      workspace: { root: input.root, revision: "native-preview-storage" },
      signal: input.signal,
      current,
      authorize: async () => current(),
    };
    const layout = await (options.prepare ?? prepareConfiguredNativeBuildStorage)({
      directory: options.directory,
      homeDir: options.homeDir ?? os.homedir(),
      context,
      operationId: `flutter-${randomUUID()}`,
      check: async (executable, args, checkContext) => {
        const result = await runNativeCommand(executable, args, {
          cwd: checkContext.workspace.root,
          env: options.environment,
          signal: checkContext.signal,
          timeoutMs: 10000,
          maxOutputBytes: 65536,
        });
        if (result.exitCode !== 0) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
        return result.stdout;
      },
    });
    if (!current()) throw new Error("NATIVE_TARGET_DENIED");
    if (layout.workspaceRoot !== input.root) throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    const launcher = layout.launcher;
    if (
      launcher &&
      (!launcher.workspaceRoot || (await realpath(launcher.workspaceRoot)) !== input.root)
    )
      throw new Error("NATIVE_PREVIEW_UNAVAILABLE");
    if (!current()) throw new Error("NATIVE_TARGET_DENIED");
    return {
      managedRoot: layout.derivedDataPath,
      environment: {
        TMPDIR: `${layout.tmpRoot}${path.sep}`,
        TMP: layout.tmpRoot,
        TEMP: layout.tmpRoot,
        // Prepared packages retain their existing cache on ordinary installations.
        // Enrolled layouts supply a stable task cache, independent of this operation.
        ...(launcher
          ? {
              PUB_CACHE: path.join(layout.cacheRoot, "pub"),
              GRADLE_USER_HOME: path.join(layout.cacheRoot, "gradle"),
              XDG_CACHE_HOME: layout.cacheRoot,
              CLANG_MODULE_CACHE_PATH: path.join(layout.cacheRoot, "clang"),
              SWIFT_MODULECACHE_PATH: path.join(layout.cacheRoot, "swift"),
            }
          : {}),
      },
      ...(launcher?.workspaceRoot
        ? {
            launcher: {
              executable: launcher.executable,
              args: launcher.args,
              workspaceRoot: launcher.workspaceRoot,
            },
          }
        : {}),
    };
  };
}
