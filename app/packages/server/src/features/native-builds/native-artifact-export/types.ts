import type { ConnectedBuildReceipt } from "@getpaseo/protocol/connected-build";
import type {
  NativeArtifactExportScope,
  NativeArtifactExportSelection,
  NativeArtifactExportMethod,
  NativeArtifactExportRequirement,
  NativeArtifactExportInspection,
} from "@getpaseo/protocol/native-artifact-export";

export interface NativeArtifactExportAuthority {
  principalId: string;
  signal: AbortSignal;
  current(): boolean;
  authorize(): Promise<boolean>;
  source?: object;
}
export interface NativeArtifactExportWorkspace {
  projectId: string;
  workspaceId: string;
  root: string;
  revision: string;
}
export interface NativeBuildStorageContext {
  workspace: { root: string; revision: string };
  signal: AbortSignal;
  current(): boolean;
  authorize(): Promise<boolean>;
}
export interface ResolvedIosArtifactExportContext {
  scope: NativeArtifactExportScope;
  workspace: { root: string; revision: string };
  sourceReceipt: ConnectedBuildReceipt;
  verifiedSourceDigest: string;
  selection: NativeArtifactExportSelection;
  method: NativeArtifactExportMethod;
  /** Host-resolved project-relative container, never a caller path. */
  projectPath: string;
  signal: AbortSignal;
  current(): boolean;
  authorize(): Promise<boolean>;
  observe?(event: { step: "archive" | "export"; phase: "started" | "succeeded" }): void;
}
export interface ResolvedIosArtifactExportStorage {
  taskName: string;
  workspaceRoot: string;
  outputRoot: string;
  archivePath: string;
  derivedDataPath: string;
  sourcePackagesPath: string;
  resultBundlePath: string;
  tmpRoot: string;
  cacheRoot: string;
  symroot: string;
  objroot: string;
  /** Trusted storage owner only. Arguments precede the fixed fastlane invocation. */
  launcher?: { executable: string; args: string[]; workspaceRoot?: string };
}
export interface IosArtifactExportStoragePort {
  inspect(context: NativeBuildStorageContext): Promise<NativeArtifactExportRequirement>;
  /** Existing configured cache/temp placement for installed read-only tool probes. */
  inspectionOptions?(
    context: NativeBuildStorageContext,
  ): Promise<{ args: string[]; env: Record<string, string> }>;
  prepare(
    context: NativeBuildStorageContext,
    operationId: string,
  ): Promise<ResolvedIosArtifactExportStorage>;
}
export interface ProducedIosArtifact {
  outputRoot: string;
  relativePath: string;
  fileName: string;
  size: number;
  sha256: string;
  signing: { verified: true; teamId?: string };
  toolchain: { xcodeVersion: string; buildVersion: string; fastlaneVersion: string };
}
export interface IosArtifactExportPort {
  inspect(context: ResolvedIosArtifactExportContext): Promise<NativeArtifactExportInspection>;
  export(
    context: ResolvedIosArtifactExportContext,
    input: { operationId: string; review: NativeArtifactExportInspection },
  ): Promise<ProducedIosArtifact>;
}
