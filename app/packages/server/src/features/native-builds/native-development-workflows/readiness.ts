import os from "node:os";
import { runNativeCommand } from "../../app-development/native-app-preview/index.js";
import type { NativeBuildReadinessRequirement } from "@getpaseo/protocol/native-build-readiness";
import {
  createSystemNativeBuildReadinessInspectors,
  adaptNativeArtifactExportInspection,
  adaptFlutterReadiness,
  readinessRequirement,
  type ResolvedNativeBuildReadinessContext,
} from "../native-build-readiness/index.js";
import { inspectFlutterReadiness } from "../../app-development/native-app-preview/index.js";
import {
  inspectConfiguredNativeBuildStorage,
  type NativeArtifactExportService,
  type NativeArtifactExportAuthority,
  type IosArtifactExportPort,
} from "../native-artifact-export/index.js";
import type { NativeDevelopmentHostOptions, NativeDevelopmentReadinessContext } from "./host.js";

function combinedReadinessStatus(
  values: string[],
): "unsupported" | "unknown" | "missing" | "ready" {
  if (values.includes("unsupported")) return "unsupported";
  if (values.includes("unknown")) return "unknown";
  if (values.includes("missing")) return "missing";
  return "ready";
}
function desktopStatus(exitCode: number, user: string): "ready" | "missing" | "unknown" {
  if (exitCode !== 0) return "unknown";
  if (user === os.userInfo().username) return "ready";
  return user === "root" || user === "loginwindow" ? "missing" : "unknown";
}

export function readinessTargetRequirements(
  context: ResolvedNativeBuildReadinessContext,
  inventory: Awaited<ReturnType<NativeDevelopmentHostOptions["inspectInventory"]>>,
): NativeBuildReadinessRequirement[] {
  const requirements = inventory.requirements.filter(
    (item) => !item.platform || item.platform === context.selection.platform,
  );
  const androidBuildIds = new Set([
    "java",
    "java-compiler",
    "android-sdk",
    "android-sdk-components",
    "gradle-wrapper",
  ]);
  const build =
    context.selection.platform === "android"
      ? requirements
          .filter((item) => androidBuildIds.has(item.id))
          .map((item) =>
            item.status === "missing" && (item.id === "java" || item.id === "java-compiler")
              ? "unknown"
              : item.status,
          )
      : [];
  const buildStatus = combinedReadinessStatus(build);
  const result = [
    readinessRequirement(
      "native-target",
      buildStatus,
      buildStatus === "ready" ? null : "open-native-preview",
    ),
  ];
  if (context.selection.requiresSimulator) {
    const selected = inventory.targets.some(
      (target) =>
        target.id === context.selection.nativeTargetId &&
        target.platform === context.selection.platform,
    );
    const runtime = requirements
      .filter((item) => /simulator|emulator|avd|runtime|device|android-target/iu.test(item.id))
      .map((item) => item.status);
    const runtimeStatus = selected ? combinedReadinessStatus(runtime) : "missing";
    result.push(
      readinessRequirement(
        "simulator-runtime",
        runtimeStatus,
        runtimeStatus === "ready" ? null : "open-native-preview",
      ),
    );
  }
  return result;
}

export function createReadinessInspectors(
  options: NativeDevelopmentHostOptions,
  artifacts: NativeArtifactExportService,
  platform: NodeJS.Platform,
  exporter: (authority: NativeArtifactExportAuthority) => IosArtifactExportPort,
) {
  const origin = (context: ResolvedNativeBuildReadinessContext) =>
    context as NativeDevelopmentReadinessContext;
  const inspectTargets = async (
    context: ResolvedNativeBuildReadinessContext,
  ): Promise<NativeBuildReadinessRequirement[]> => {
    const inventory = await options.inspectInventory({
      root: context.workspace.root,
      includeFlutter: true,
      signal: context.signal,
      authorize: context.current,
    });
    // Selection is re-resolved from project metadata by the host. Runtime prerequisites
    // apply only to simulator preview; tool failures are probed by the readiness owner.
    return readinessTargetRequirements(context, inventory);
  };
  return createSystemNativeBuildReadinessInspectors({
    environment: options.environment,
    platform,
    inspectTargets,
    storage: {
      async inspect(context) {
        if (context.binding.intent.kind === "ios-signed-export") return [];
        const requirement = await inspectConfiguredNativeBuildStorage({
          directory: options.directory,
          homeDir: os.homedir(),
          context,
          check: async (executable, args, checkContext) => {
            const result = await runNativeCommand(executable, args, {
              cwd: checkContext.workspace.root,
              env: options.environment,
              signal: checkContext.signal,
              timeoutMs: 10000,
              maxOutputBytes: 65536,
            });
            if (result.exitCode !== 0) throw new Error("NATIVE_EXPORT_STORAGE_UNAVAILABLE");
            return result.stdout;
          },
        });
        return [
          readinessRequirement(
            "storage",
            requirement.status,
            requirement.status === "ready" ? null : "check-build-storage",
          ),
        ];
      },
    },
    inspectDesktopSession: async (context) => {
      if (!context.selection.requiresDesktopSession) return [];
      if (platform !== "darwin")
        return [readinessRequirement("desktop-session", "unsupported", "select-supported-host")];
      try {
        const result = await runNativeCommand("/usr/bin/stat", ["-f", "%Su", "/dev/console"], {
          cwd: context.workspace.root,
          env: options.environment,
          signal: context.signal,
          timeoutMs: 3000,
          maxOutputBytes: 4096,
        });
        const user = result.stdout.trim();
        const status = desktopStatus(result.exitCode, user);
        return [
          readinessRequirement(
            "desktop-session",
            status,
            status === "ready" ? null : "open-native-preview",
          ),
        ];
      } catch {
        return [readinessRequirement("desktop-session", "unknown", "open-native-preview")];
      }
    },
    verifySource: async (context) => {
      if (!context.sourceReceipt)
        return [readinessRequirement("source", "unknown", "check-source-sync")];
      await options.verifyReceipt(
        { workspaceId: context.workspace.workspaceId, receipt: context.sourceReceipt },
        origin(context).originalAuthority,
      );
      return [readinessRequirement("source", "ready")];
    },
    inspectExport: async (context) => {
      if (context.binding.intent.kind !== "ios-signed-export" || !context.sourceReceipt)
        return [readinessRequirement("signing", "unknown", "show-signing-setup")];
      const authority = origin(context).originalAuthority;
      const resolved = await artifacts.resolveContext(
        {
          workspaceId: context.workspace.workspaceId,
          targetId: context.selection.nativeTargetId,
          method: context.binding.intent.method,
          sourceReceipt: context.sourceReceipt,
        },
        authority,
      );
      const inspection = await exporter(authority).inspect(resolved);
      return adaptNativeArtifactExportInspection(context, inspection);
    },
    inspectFlutter: async (context) => {
      if (!(await context.authorize()) || !context.current() || context.signal.aborted)
        throw new Error("NATIVE_BUILD_READINESS_DENIED");
      const result = await inspectFlutterReadiness({
        root: context.workspace.root,
        environment: {
          ...options.environment,
          ...(await options.inspectFlutterEnvironment?.(context)),
        },
        platform,
        targetPlatform: context.selection.platform,
        intent: context.binding.intent.kind === "ios-signed-export" ? "archive" : "development",
        signal: context.signal,
        authorize: () => !context.signal.aborted && context.current(),
      });
      if (!(await context.authorize()) || !context.current() || context.signal.aborted)
        throw new Error("NATIVE_BUILD_READINESS_DENIED");
      return adaptFlutterReadiness(context, result);
    },
  });
}
