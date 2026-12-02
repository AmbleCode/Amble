import path from "node:path";
import type { ConnectedBuildReceipt } from "@getpaseo/protocol/connected-build";
import type {
  NativeBuildReadinessBinding,
  NativeBuildReadinessIntent,
} from "@getpaseo/protocol/native-build-readiness";
import {
  createNativeArtifactExportService,
  createNativeArtifactExportSession,
  type IosArtifactExportPort,
  type IosArtifactExportStoragePort,
  type NativeArtifactExportAuthority,
  type NativeArtifactExportWorkspace,
} from "../native-artifact-export/index.js";
import {
  createNativeBuildReadinessService,
  createNativeBuildReadinessSession,
  type NativeBuildReadinessAuthority,
  type ResolvedNativeBuildReadinessContext,
} from "../native-build-readiness/index.js";
import type { NativeBuildTargetSelection } from "../../app-development/native-app-preview/index.js";
import { createReadinessInspectors } from "./readiness.js";
import type { SessionOutboundMessage } from "../../../server/messages.js";

type ResolvedTarget = NativeBuildTargetSelection & { projectId: string; workspaceId: string };
export interface NativeDevelopmentHostOptions {
  serverId: string;
  directory: string;
  environment: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  resolveWorkspace(workspaceId: string): Promise<NativeArtifactExportWorkspace | null>;
  inspectTarget(input: {
    workspaceId: string;
    targetId: string;
    includeFlutter?: boolean;
    signal: AbortSignal;
    authorize(): Promise<boolean>;
  }): Promise<ResolvedTarget | null>;
  inspectInventory(input: {
    root: string;
    includeFlutter?: boolean;
    signal: AbortSignal;
    authorize(): boolean;
  }): Promise<{
    targets: Array<{ id: string; platform: string }>;
    requirements: Array<{
      id: string;
      platform?: string;
      status: "ready" | "missing" | "unknown" | "unsupported";
    }>;
    setupRequired: boolean;
  }>;
  verifyReceipt(
    input: { workspaceId: string; receipt: ConnectedBuildReceipt },
    authority: NativeArtifactExportAuthority,
  ): Promise<ConnectedBuildReceipt>;
  acquireMutation(workspaceId: string, signal: AbortSignal): Promise<() => void>;
  inspectFlutterEnvironment?(context: {
    workspace: { root: string; revision: string };
    signal: AbortSignal;
    current(): boolean;
    authorize(): Promise<boolean>;
  }): Promise<NodeJS.ProcessEnv>;
}
export interface NativeDevelopmentSessionOptions {
  authority(workspaceId: string, publish: boolean): Promise<NativeArtifactExportAuthority | null>;
  createExporter(binding: {
    assertAuthorized(): Promise<void>;
    current(): boolean;
    signal: AbortSignal;
    storage?: IosArtifactExportStoragePort;
    directory?: string;
  }): IosArtifactExportPort;
  emit(message: SessionOutboundMessage): void;
}
export interface NativeDevelopmentReadinessContext extends ResolvedNativeBuildReadinessContext {
  originalAuthority: NativeArtifactExportAuthority;
  nativeSelection: ResolvedTarget;
}
export async function assertDevelopmentAuthority(
  authority: NativeArtifactExportAuthority,
): Promise<void> {
  if (authority.signal.aborted || !authority.current())
    throw new Error("NATIVE_BUILD_READINESS_DENIED");
  const allowed = await authority.authorize();
  if (!allowed || authority.signal.aborted || !authority.current())
    throw new Error("NATIVE_BUILD_READINESS_DENIED");
}
function samePeer(
  first: ConnectedBuildReceipt["source"],
  second: ConnectedBuildReceipt["source"],
): boolean {
  return (
    first.serverId === second.serverId &&
    first.workspaceId === second.workspaceId &&
    first.projectId === second.projectId
  );
}
function buildConfiguration(
  intent: NativeBuildReadinessIntent,
  framework?: string,
): "Debug" | "Release" {
  if (intent.kind === "ios-signed-export") return "Release";
  if (intent.kind === "native-build") return intent.configuration;
  return intent.updateMode === "bundled" && framework === "expo" ? "Release" : "Debug";
}
export function createNativeDevelopmentHost(options: NativeDevelopmentHostOptions) {
  const platform = options.platform ?? process.platform;
  const createSession = (session: NativeDevelopmentSessionOptions) => {
    const exporter = (authority: NativeArtifactExportAuthority) =>
      session.createExporter({
        signal: authority.signal,
        current: authority.current,
        assertAuthorized: () => assertDevelopmentAuthority(authority),
        directory: path.join(options.directory, "outputs"),
      });
    const resolveSelection = async (
      workspaceId: string,
      targetId: string,
      authority?: NativeArtifactExportAuthority,
    ) => {
      if (!authority) return null;
      await assertDevelopmentAuthority(authority);
      const target = await options.inspectTarget({
        workspaceId,
        targetId,
        includeFlutter: true,
        signal: authority.signal,
        authorize: authority.authorize,
      });
      await assertDevelopmentAuthority(authority);
      if (!target || target.platform !== "ios" || !target.scheme) return null;
      return {
        projectPath: target.projectPath,
        selection: {
          selectionId: target.targetId,
          nativeTargetId: target.targetId,
          revision: target.targetSelectionRevision,
          scheme: target.scheme,
          configuration: "Release" as const,
          profileRevision: null,
        },
      };
    };
    const artifacts = createNativeArtifactExportService({
      serverId: options.serverId,
      directory: path.join(options.directory, "jobs"),
      resolveWorkspace: options.resolveWorkspace,
      resolveSelection,
      verifyTargetReceipt: options.verifyReceipt,
      acquireMutation: options.acquireMutation,
      exporter,
    });
    const resolveContext = async (
      binding: NativeBuildReadinessBinding,
      sourceReceipt: ConnectedBuildReceipt | null,
      authority: NativeBuildReadinessAuthority,
    ): Promise<NativeDevelopmentReadinessContext | null> => {
      await assertDevelopmentAuthority(authority);
      if (binding.target.serverId !== options.serverId) return null;
      const workspace = await options.resolveWorkspace(binding.target.workspaceId);
      await assertDevelopmentAuthority(authority);
      if (!workspace || workspace.projectId !== binding.target.projectId) return null;
      if (sourceReceipt) {
        if (
          !samePeer(sourceReceipt.source, binding.source) ||
          !samePeer(sourceReceipt.target, binding.target) ||
          sourceReceipt.digest !== binding.sourceDigest
        )
          return null;
        await options.verifyReceipt(
          { workspaceId: workspace.workspaceId, receipt: sourceReceipt },
          authority,
        );
      } else if (!samePeer(binding.source, binding.target) || binding.sourceDigest !== null)
        return null;
      const target = await options.inspectTarget({
        workspaceId: workspace.workspaceId,
        targetId: binding.intent.nativeTargetId,
        includeFlutter: true,
        signal: authority.signal,
        authorize: authority.authorize,
      });
      await assertDevelopmentAuthority(authority);
      if (!target || (target.platform !== "ios" && target.platform !== "android")) return null;
      const pinnedWorkspace = JSON.stringify(workspace);
      const pinnedTarget = JSON.stringify(target);
      const authorize = async () => {
        if (authority.signal.aborted || !authority.current() || !(await authority.authorize()))
          return false;
        const currentWorkspace = await options.resolveWorkspace(workspace.workspaceId);
        const allowed = await authority.authorize();
        return (
          allowed &&
          !authority.signal.aborted &&
          authority.current() &&
          JSON.stringify(currentWorkspace) === pinnedWorkspace
        );
      };
      const verifySelection = async () => {
        if (!(await authorize())) return false;
        const currentTarget = await options.inspectTarget({
          workspaceId: workspace.workspaceId,
          targetId: target.targetId,
          includeFlutter: true,
          signal: authority.signal,
          authorize: authority.authorize,
        });
        const allowed = await authority.authorize();
        return (
          allowed &&
          !authority.signal.aborted &&
          authority.current() &&
          JSON.stringify(currentTarget) === pinnedTarget
        );
      };
      const intent = binding.intent;
      const configuration = buildConfiguration(intent, target.framework);
      return {
        binding,
        sourceReceipt,
        workspace,
        originalAuthority: authority,
        nativeSelection: target,
        signal: authority.signal,
        current: authority.current,
        authorize,
        verifySelection,
        selection: {
          nativeTargetId: target.targetId,
          revision: target.targetSelectionRevision,
          platform: target.platform,
          framework: target.framework ?? "native",
          configuration,
          requiresSimulator: intent.kind === "simulator-preview",
          requiresSigning: intent.kind === "ios-signed-export",
          requiresDesktopSession: target.platform === "ios" && intent.kind === "simulator-preview",
        },
      };
    };
    const readiness = createNativeBuildReadinessService({
      serverId: options.serverId,
      resolveContext,
      inspectors: createReadinessInspectors(options, artifacts, platform, exporter),
    });
    const exportsSession = createNativeArtifactExportSession({
      service: artifacts,
      authority: (workspaceId) => session.authority(workspaceId, true),
      emit: session.emit,
    });
    const readinessSession = createNativeBuildReadinessSession({
      service: readiness,
      authority: (workspaceId, intent: NativeBuildReadinessIntent) =>
        session.authority(workspaceId, intent.kind === "ios-signed-export"),
      emit: session.emit,
    });
    return {
      dispatch(message: Parameters<typeof exportsSession.dispatch>[0]) {
        return exportsSession.dispatch(message) ?? readinessSession.dispatch(message);
      },
      revoke() {
        exportsSession.revoke();
        readinessSession.revoke();
      },
      async dispose() {
        await Promise.allSettled([exportsSession.dispose(), readinessSession.dispose()]);
        await readiness.dispose();
      },
    };
  };
  return { supportsArtifactExport: platform === "darwin", createSession };
}
export type NativeDevelopmentHost = ReturnType<typeof createNativeDevelopmentHost>;
export type NativeDevelopmentSession = ReturnType<NativeDevelopmentHost["createSession"]>;
