import path from "node:path";
import { lstat } from "node:fs/promises";
import type {
  NativeProjectSetup,
  NativeProjectPreparation,
} from "@getpaseo/protocol/native-preview-control";
import { createNativeMetadataGateway } from "./filesystem.js";
import { runNativeCommand } from "./command.js";
import { nativeToolEnvironment } from "./environment.js";
import { inspectNativeProjectStructure } from "./discovery.js";
import { resolveExpoCli } from "./expo-cli.js";

type Platform = "ios" | "android";
interface Context {
  root: string;
  signal: AbortSignal;
  authorize(): boolean;
}
function allowed(input: Context): void {
  if (input.signal.aborted || !input.authorize()) throw new Error("NATIVE_TARGET_DENIED");
}

/** Bounded package metadata only: discovery never evaluates app config or plugins. */
export async function inspectExpoProject(
  input: Context,
  platform = process.platform,
): Promise<NativeProjectSetup | undefined> {
  allowed(input);
  const fs = createNativeMetadataGateway(input.root, input.authorize);
  const root = await fs.realpath(input.root);
  if (!root) return undefined;
  let metadata: {
    dependencies?: Record<string, unknown>;
    devDependencies?: Record<string, unknown>;
  };
  try {
    metadata = JSON.parse(await fs.readFile(path.join(root, "package.json"), 256 * 1024));
  } catch {
    return undefined;
  }
  if (
    typeof metadata?.dependencies?.expo !== "string" &&
    typeof metadata?.devDependencies?.expo !== "string"
  )
    return undefined;
  const cli = await resolveExpoCli({ root, authorize: input.authorize });
  const platforms: NativeProjectSetup["platforms"] = [];
  for (const name of ["ios", "android"] as const) {
    // lstat includes dangling links: an existing folder is never an offer to overwrite it.
    const present = await lstat(path.join(root, name)).then(
      () => true,
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return false;
        throw new Error("EXPO_SETUP_PATH_DENIED");
      },
    );
    let status: NativeProjectSetup["platforms"][number]["status"] = "missing";
    if (name === "ios" && platform !== "darwin") status = "unsupported";
    if (present) status = "present";
    platforms.push({ platform: name, status });
  }
  allowed(input);
  return { kind: "expo", cliReady: Boolean(cli), platforms };
}

export function createExpoProjectPreparation(options: {
  environment: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  run?: typeof runNativeCommand;
}) {
  const locks = new Set<string>();
  const run = options.run ?? runNativeCommand;
  return {
    async prepare(input: Context & { platform: Platform }): Promise<void> {
      allowed(input);
      const fs = createNativeMetadataGateway(input.root, input.authorize);
      const root = await fs.realpath(input.root);
      if (!root) throw new Error("EXPO_SETUP_PATH_DENIED");
      if (locks.has(root)) throw new Error("EXPO_SETUP_UNAVAILABLE");
      locks.add(root);
      try {
        const project = await inspectExpoProject({ ...input, root }, options.platform);
        const target = project?.platforms.find((item) => item.platform === input.platform);
        if (target?.status === "present") throw new Error("EXPO_SETUP_EXISTS");
        if (!project?.cliReady || target?.status !== "missing")
          throw new Error("EXPO_SETUP_UNAVAILABLE");
        const cli = await resolveExpoCli({ root, authorize: input.authorize });
        if (!cli) throw new Error("EXPO_SETUP_PATH_DENIED");
        allowed(input);
        // Execute only the project's installed CLI, hoisted or local; no npx download or destructive --clean.
        // Expo owns native generation and dependency/Pods installation, explicitly requested.
        const result = await run(
          process.execPath,
          [cli, "prebuild", "--platform", input.platform],
          {
            cwd: root,
            env: {
              ...nativeToolEnvironment(options.environment),
              ELECTRON_RUN_AS_NODE: "1",
              CI: "1",
              EXPO_NO_TELEMETRY: "1",
            },
            signal: input.signal,
            timeoutMs: 30 * 60_000,
            maxOutputBytes: 4 * 1024 * 1024,
          },
        );
        allowed(input);
        const directory = path.join(root, input.platform);
        if (result.exitCode !== 0 || (await fs.realpath(directory)) !== directory)
          throw new Error("EXPO_SETUP_FAILED");
        const structure = await inspectNativeProjectStructure(root);
        allowed(input);
        if (!structure.targets.some((nativeTarget) => nativeTarget.platform === input.platform))
          throw new Error("EXPO_SETUP_FAILED");
      } finally {
        locks.delete(root);
      }
    },
  };
}

/** Preparation has the workspace session's authority, cancellation and process-tree owner. */
export function createExpoProjectControl(
  input: Context & {
    prepare: ReturnType<typeof createExpoProjectPreparation>["prepare"];
  },
) {
  let state: NativeProjectPreparation | undefined;
  let controller: AbortController | undefined;
  let pending: Promise<void> | undefined;
  let disposed = false;
  const cancel = () => controller?.abort();
  input.signal.addEventListener("abort", cancel);
  return {
    busy: () => Boolean(pending),
    async request(action: { kind: string; platform?: Platform }) {
      if (disposed) return { ok: false as const, code: "NATIVE_TARGET_DENIED" as const };
      allowed(input);
      if (action.kind === "project-cancel") {
        cancel();
        await pending;
      } else if (action.kind === "project-prepare") {
        if (pending) return { ok: false as const, code: "NATIVE_PREVIEW_BUSY" as const };
        if (!action.platform) return { ok: false as const, code: "NATIVE_TARGET_DENIED" as const };
        const platform = action.platform;
        const own = new AbortController();
        controller = own;
        state = { platform, phase: "preparing" };
        pending = Promise.resolve()
          .then(() => {
            allowed(input);
            return input.prepare({ ...input, platform, signal: own.signal });
          })
          .then(() => {
            state = { platform, phase: "completed" };
            return undefined;
          })
          .catch((error: unknown) => {
            const code =
              error instanceof Error &&
              ["EXPO_SETUP_EXISTS", "EXPO_SETUP_UNAVAILABLE", "EXPO_SETUP_PATH_DENIED"].includes(
                error.message,
              )
                ? (error.message as
                    | "EXPO_SETUP_EXISTS"
                    | "EXPO_SETUP_UNAVAILABLE"
                    | "EXPO_SETUP_PATH_DENIED")
                : "EXPO_SETUP_FAILED";
            state = own.signal.aborted
              ? { platform, phase: "cancelled", code: "EXPO_SETUP_CANCELLED" }
              : { platform, phase: "failed", code };
          })
          .finally(() => {
            pending = undefined;
            controller = undefined;
          });
      }
      allowed(input);
      return { ok: true as const, ...(state ? { projectPreparation: { ...state } } : {}) };
    },
    async dispose() {
      disposed = true;
      input.signal.removeEventListener("abort", cancel);
      cancel();
      await pending;
    },
  };
}
