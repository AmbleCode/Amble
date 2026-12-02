import { constants } from "node:fs";
import { lstat, mkdir, open, readFile, realpath, rename, access, statfs } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import {
  NativeArtifactExportJobSchema,
  type NativeArtifactExportJob,
} from "@getpaseo/protocol/native-artifact-export";
import type {
  IosArtifactExportStoragePort,
  ResolvedIosArtifactExportContext,
  ResolvedIosArtifactExportStorage,
  NativeBuildStorageContext,
} from "./types.js";

export class NativeArtifactExportError extends Error {
  readonly code: import("@getpaseo/protocol/native-artifact-export").NativeArtifactExportDiagnosticCode;
  constructor(
    code: import("@getpaseo/protocol/native-artifact-export").NativeArtifactExportDiagnosticCode,
  ) {
    super(code);
    this.code = code;
  }
}
export function fail(code: NativeArtifactExportError["code"]): never {
  throw new NativeArtifactExportError(code);
}
export const hash = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");
export async function assertExportAuthority(
  context: Pick<ResolvedIosArtifactExportContext, "signal" | "current" | "authorize">,
) {
  if (
    context.signal.aborted ||
    !context.current() ||
    !(await context.authorize()) ||
    context.signal.aborted ||
    !context.current()
  )
    fail("NATIVE_EXPORT_DENIED");
}
export async function privateDirectory(
  directory: string,
  create = false,
  privateOnly = true,
): Promise<void> {
  if (!path.isAbsolute(directory) || path.resolve(directory) !== directory)
    fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
  // Check every existing ancestor before allowing recursive creation.
  const parts = directory.slice(path.parse(directory).root.length).split(path.sep).filter(Boolean);
  let current = path.parse(directory).root;
  for (const segment of parts) {
    current = path.join(current, segment);
    try {
      const stat = await lstat(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT" || !create) throw error;
      await mkdir(current, { mode: 0o700 });
    }
  }
  if ((await realpath(directory)) !== directory) fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
  const stat = await lstat(directory);
  if (
    privateOnly &&
    process.platform !== "win32" &&
    ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid?.())
  )
    fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
}
export interface NativeArtifactExportStoragePolicy {
  /** Existing configured host owner checks its mount/UUID/launcher, not client input. */
  validate(
    layout: ResolvedIosArtifactExportStorage,
    context: NativeBuildStorageContext,
  ): Promise<void>;
  layout?(
    context: NativeBuildStorageContext,
    operationId: string,
  ): ResolvedIosArtifactExportStorage;
  inspectionOptions?(context: NativeBuildStorageContext): {
    args: string[];
    env: Record<string, string>;
  };
}
export function createNativeArtifactExportStorage(options: {
  directory: string;
  policy?: NativeArtifactExportStoragePolicy;
  minimumFreeBytes?: number;
}): IosArtifactExportStoragePort {
  const layout = (
    context: NativeBuildStorageContext,
    operationId: string,
  ): ResolvedIosArtifactExportStorage => {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/u.test(operationId)) fail("NATIVE_EXPORT_INVALID");
    if (options.policy?.layout) return options.policy.layout(context, operationId);
    const root = path.join(options.directory, hash(operationId));
    return {
      taskName: hash(operationId),
      workspaceRoot: context.workspace.root,
      outputRoot: path.join(root, "export"),
      archivePath: path.join(root, "archive", "App.xcarchive"),
      derivedDataPath: path.join(root, "DerivedData"),
      sourcePackagesPath: path.join(root, "SourcePackages"),
      resultBundlePath: path.join(root, "result.xcresult"),
      tmpRoot: path.join(root, "tmp"),
      cacheRoot: path.join(root, "cache"),
      symroot: path.join(root, "products"),
      objroot: path.join(root, "objects"),
    };
  };
  const validate = async (
    value: ResolvedIosArtifactExportStorage,
    context: NativeBuildStorageContext,
    create: boolean,
  ) => {
    await assertExportAuthority(context);
    // A configured policy is checked before any output directory is created.
    await options.policy?.validate(value, context);
    await privateDirectory(context.workspace.root, false, false);
    for (const directory of [
      value.outputRoot,
      path.dirname(value.archivePath),
      value.derivedDataPath,
      value.sourcePackagesPath,
      path.dirname(value.resultBundlePath),
      value.tmpRoot,
      value.cacheRoot,
      value.symroot,
      value.objroot,
    ])
      await privateDirectory(directory, create);
    await options.policy?.validate(value, context);
    await assertExportAuthority(context);
  };
  return {
    async inspectionOptions(context) {
      await assertExportAuthority(context);
      await options.policy?.validate(layout(context, "inspection"), context);
      const value = options.policy?.inspectionOptions?.(context) ?? { args: [], env: {} };
      await assertExportAuthority(context);
      return value;
    },
    async inspect(context) {
      try {
        const value = layout(context, "inspection");
        await assertExportAuthority(context);
        await privateDirectory(context.workspace.root, false, false);
        await options.policy?.validate(value, context);
        // Inspection never creates directories; a fresh owned child may use its existing parent.
        let root = options.directory;
        for (;;) {
          try {
            await privateDirectory(root, false, root === options.directory && !options.policy);
            break;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT" || path.dirname(root) === root)
              throw error;
            root = path.dirname(root);
          }
        }
        await access(root, constants.W_OK);
        const volume = await statfs(root);
        const available = Number(volume.bavail) * Number(volume.bsize);
        const minimum = options.minimumFreeBytes ?? 1024 ** 3;
        if (
          !Number.isSafeInteger(minimum) ||
          minimum < 1 ||
          !Number.isFinite(available) ||
          available < minimum
        )
          fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
        await assertExportAuthority(context);
        return { id: "storage", status: "ready", code: null, recoveryId: null };
      } catch {
        return {
          id: "storage",
          status: "unknown",
          code: "NATIVE_EXPORT_STORAGE_UNAVAILABLE",
          recoveryId: "check-build-storage",
        };
      }
    },
    async prepare(context, operationId) {
      const value = layout(context, operationId);
      await validate(value, context, true);
      return value;
    },
  };
}

/** Use an already-enrolled host launcher when present; no developer-specific product constants. */
export async function createConfiguredNativeArtifactExportStorage(options: {
  directory: string;
  homeDir: string;
  check(executable: string, args: string[], context: NativeBuildStorageContext): Promise<string>;
}): Promise<IosArtifactExportStoragePort> {
  const configPath = path.join(options.homeDir, ".config", "amble-build-volume.json");
  let config: { schema: number; status: string; root: string; volumeUuid: string };
  try {
    const stat = await lstat(configPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 8192)
      fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
    config = JSON.parse(await readFile(configPath, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return createNativeArtifactExportStorage({ directory: options.directory });
    // An enrolled but unreadable policy must never fall back to generic storage.
    return {
      async inspect() {
        return {
          id: "storage",
          status: "unknown",
          code: "NATIVE_EXPORT_STORAGE_UNAVAILABLE",
          recoveryId: "check-build-storage",
        };
      },
      async prepare() {
        return fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
      },
    };
  }
  const launcher = path.join(options.homeDir, ".local", "bin", "amble-build");
  if (
    config.schema !== 1 ||
    config.status !== "ACTIVE" ||
    typeof config.root !== "string" ||
    !path.isAbsolute(config.root) ||
    typeof config.volumeUuid !== "string"
  )
    return {
      async inspect() {
        return {
          id: "storage",
          status: "unknown",
          code: "NATIVE_EXPORT_STORAGE_UNAVAILABLE",
          recoveryId: "check-build-storage",
        };
      },
      async prepare() {
        return fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
      },
    };
  const root = config.root;
  const policy: NativeArtifactExportStoragePolicy = {
    inspectionOptions(context) {
      const key = hash(context.workspace.root);
      const cacheRoot = policy.layout!(context, "inspection").cacheRoot;
      return {
        args: [
          "-derivedDataPath",
          path.join(root, "builds", "inspection", key),
          "-clonedSourcePackagesDirPath",
          path.join(root, "cache", "inspection", key, "SourcePackages"),
        ],
        env: {
          TMPDIR: path.join(root, "tmp") + path.sep,
          TMP: path.join(root, "tmp"),
          TEMP: path.join(root, "tmp"),
          XDG_CACHE_HOME: path.join(root, "cache"),
          CLANG_MODULE_CACHE_PATH: path.join(root, "cache", "inspection", key, "clang"),
          SWIFT_MODULECACHE_PATH: path.join(root, "cache", "inspection", key, "swift"),
          PUB_CACHE: path.join(cacheRoot, "pub"),
          GRADLE_USER_HOME: path.join(cacheRoot, "gradle"),
        },
      };
    },
    layout(context, operationId) {
      const relative = path.relative(path.join(root, "workspaces"), context.workspace.root);
      const task = relative.split(path.sep)[0] ?? "";
      if (
        !task ||
        relative.startsWith("..") ||
        path.isAbsolute(relative) ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/u.test(task)
      )
        fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
      const suffix = hash(operationId);
      return {
        taskName: task,
        workspaceRoot: context.workspace.root,
        outputRoot: path.join(root, "releases", task, suffix, "export"),
        archivePath: path.join(root, "builds", task, suffix, "App.xcarchive"),
        derivedDataPath: path.join(root, "builds", task, suffix, "DerivedData"),
        sourcePackagesPath: path.join(root, "cache", task, "SourcePackages"),
        resultBundlePath: path.join(root, "builds", task, suffix, "result.xcresult"),
        tmpRoot: path.join(root, "tmp", task, suffix),
        cacheRoot: path.join(root, "cache", task),
        symroot: path.join(root, "builds", task, suffix, "products"),
        objroot: path.join(root, "builds", task, suffix, "objects"),
        launcher: {
          executable: launcher,
          args: ["run", task, "--"],
          workspaceRoot: path.join(root, "workspaces", task),
        },
      };
    },
    async validate(value, context) {
      if (
        config.schema !== 1 ||
        config.status !== "ACTIVE" ||
        !path.isAbsolute(root) ||
        typeof config.volumeUuid !== "string"
      )
        fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
      const result: unknown = JSON.parse(await options.check(launcher, ["check"], context));
      if (
        !result ||
        typeof result !== "object" ||
        !("status" in result) ||
        result.status !== "READY" ||
        !("root" in result) ||
        result.root !== root ||
        !("volumeUuid" in result) ||
        result.volumeUuid !== config.volumeUuid
      )
        fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
      for (const file of [
        value.workspaceRoot,
        value.outputRoot,
        value.archivePath,
        value.derivedDataPath,
        value.sourcePackagesPath,
        value.resultBundlePath,
        value.tmpRoot,
        value.cacheRoot,
        value.symroot,
        value.objroot,
      ]) {
        const relative = path.relative(root, file);
        if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
          fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
      }
    },
  };
  return createNativeArtifactExportStorage({ directory: root, policy });
}

/** Passive readiness over the same configured storage owner; creates no staging or reviews. */
export async function inspectConfiguredNativeBuildStorage(options: {
  directory: string;
  homeDir: string;
  context: NativeBuildStorageContext;
  check(executable: string, args: string[], context: NativeBuildStorageContext): Promise<string>;
}): Promise<import("@getpaseo/protocol/native-artifact-export").NativeArtifactExportRequirement> {
  try {
    await assertExportAuthority(options.context);
    const storage = await createConfiguredNativeArtifactExportStorage(options);
    const result = await storage.inspect(options.context);
    await assertExportAuthority(options.context);
    return result;
  } catch {
    return {
      id: "storage",
      status: "unknown",
      code: "NATIVE_EXPORT_STORAGE_UNAVAILABLE",
      recoveryId: "check-build-storage",
    };
  }
}

/** Build-time companion to passive inspection, shared through host DI with other runtimes. */
export async function prepareConfiguredNativeBuildStorage(options: {
  directory: string;
  homeDir: string;
  context: NativeBuildStorageContext;
  operationId: string;
  check(executable: string, args: string[], context: NativeBuildStorageContext): Promise<string>;
}): Promise<ResolvedIosArtifactExportStorage> {
  await assertExportAuthority(options.context);
  const storage = await createConfiguredNativeArtifactExportStorage(options);
  const readiness = await storage.inspect(options.context);
  if (readiness.status !== "ready") fail("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
  const layout = await storage.prepare(options.context, options.operationId);
  await assertExportAuthority(options.context);
  return layout;
}

export interface StoredExportJob {
  version: 1;
  principalId: string;
  workspaceId: string;
  projectId: string;
  root: string;
  workspaceRevision: string;
  planDigest: string;
  job: NativeArtifactExportJob;
  output?: { root: string; path: string; revision: string };
}
export class NativeArtifactExportJournal {
  constructor(private readonly directory: string) {}
  private location(principalId: string, operationId: string) {
    return path.join(this.directory, `${hash(JSON.stringify([principalId, operationId]))}.json`);
  }
  async claim(record: StoredExportJob): Promise<boolean> {
    await privateDirectory(this.directory, true);
    let handle;
    try {
      handle = await open(this.location(record.principalId, record.job.operationId), "wx", 0o600);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
    try {
      await handle.writeFile(JSON.stringify(record));
      await handle.sync();
    } finally {
      await handle.close();
    }
    return true;
  }
  async read(principalId: string, operationId: string): Promise<StoredExportJob | null> {
    try {
      await privateDirectory(this.directory);
      const handle = await open(
        this.location(principalId, operationId),
        constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
      );
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.nlink !== 1 || stat.size > 64 * 1024)
          fail("NATIVE_EXPORT_INCOMPLETE");
        const value = JSON.parse(await handle.readFile("utf8")) as StoredExportJob;
        NativeArtifactExportJobSchema.parse(value.job);
        if (
          value.version !== 1 ||
          value.principalId !== principalId ||
          value.job.operationId !== operationId
        )
          fail("NATIVE_EXPORT_INCOMPLETE");
        return value;
      } finally {
        await handle.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  async write(record: StoredExportJob): Promise<void> {
    await privateDirectory(this.directory, true);
    const temp = path.join(this.directory, `.pending-${randomUUID()}`);
    const handle = await open(temp, "wx", 0o600);
    try {
      await handle.writeFile(JSON.stringify(record));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, this.location(record.principalId, record.job.operationId));
  }
}
