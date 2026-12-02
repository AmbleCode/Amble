import type { ConnectedBuildReceipt } from "@getpaseo/protocol/connected-build";
import type {
  NativeBuildReadinessBinding,
  NativeBuildReadinessIntent,
  NativeBuildReadinessRequirement,
} from "@getpaseo/protocol/native-build-readiness";

export interface NativeBuildReadinessAuthority {
  principalId: string;
  /** Session-owned identity; never accepted from a request. */
  sessionId: string;
  signal: AbortSignal;
  current(): boolean;
  authorize(): Promise<boolean>;
}
export interface ResolvedNativeBuildReadinessContext {
  binding: NativeBuildReadinessBinding;
  workspace: { projectId: string; workspaceId: string; root: string; revision: string };
  selection: {
    nativeTargetId: string;
    revision: string;
    platform: "ios" | "android";
    configuration: "Debug" | "Release";
    framework: "native" | "expo" | "flutter";
    requiresSimulator: boolean;
    requiresSigning: boolean;
    requiresDesktopSession: boolean;
    /** Existing target owner may supply exact runtime IDs for passive compatibility checks. */
    runtimeId?: string;
    deviceTypeId?: string;
  };
  sourceReceipt: ConnectedBuildReceipt | null;
  signal: AbortSignal;
  current(): boolean;
  authorize(): Promise<boolean>;
  /** Fresh exact-target inspection at report boundaries, separate from cheap live authority. */
  verifySelection?(): Promise<boolean>;
}
export type NativeBuildReadinessInspector = (
  context: ResolvedNativeBuildReadinessContext,
) => Promise<NativeBuildReadinessRequirement[]>;
export interface NativeBuildReadinessInspectors {
  inspectNative: NativeBuildReadinessInspector;
  inspectProject: NativeBuildReadinessInspector;
  inspectSource: NativeBuildReadinessInspector;
  inspectStorage: NativeBuildReadinessInspector;
  inspectDesktopSession?: NativeBuildReadinessInspector;
  inspectExport?: NativeBuildReadinessInspector;
  inspectFlutter?: NativeBuildReadinessInspector;
}
export interface NativeBuildReadinessServiceOptions {
  serverId: string;
  resolveContext(
    binding: NativeBuildReadinessBinding,
    sourceReceipt: ConnectedBuildReceipt | null,
    authority: NativeBuildReadinessAuthority,
  ): Promise<ResolvedNativeBuildReadinessContext | null>;
  inspectors: NativeBuildReadinessInspectors;
  now?(): number;
  timeoutMs?: number;
}
export type NativeBuildReadinessSessionAuthority = Omit<
  NativeBuildReadinessAuthority,
  "sessionId"
> & {
  /** Original SessionDelivery source identity, supplied by the host, never the wire. */
  source?: object;
};
export interface NativeBuildStorageReadinessPort {
  /** Existing configured local/enrolled-volume owner. No path/policy comes from the peer. */
  inspect(context: ResolvedNativeBuildReadinessContext): Promise<NativeBuildReadinessRequirement[]>;
}
export type NativeBuildReadinessIntentAuthority = (
  workspaceId: string,
  intent: NativeBuildReadinessIntent,
) => Promise<NativeBuildReadinessSessionAuthority | null>;
