import type {
  ConnectedBuildManifest,
  ConnectedBuildPeer,
  ConnectedBuildReceipt,
} from "@getpaseo/protocol/connected-build";
import type { FileObserver } from "../../../server/file-observer/index.js";

export interface ConnectedBuildWorkspace {
  projectId: string;
  workspaceId: string;
  root: string;
  revision: string;
}
export interface ConnectedBuildAuthority {
  principalId: string;
  signal: AbortSignal;
  current(): boolean;
  authorize(): Promise<boolean>;
}
export interface ConnectedBuildOptions {
  serverId: string;
  directory: string;
  platform?: NodeJS.Platform;
  resolveWorkspace(workspaceId: string): Promise<ConnectedBuildWorkspace | null>;
  /** Existing native/process owner refuses overlapping builds/materialization. */
  acquireMutation?(
    workspaceId: string,
    signal: AbortSignal,
    options?: { waitForIdleMs?: number },
  ): Promise<() => void>;
  fileObserver?: Pick<FileObserver, "subscribe">;
  subscribeScopeChanges?(listener: () => void): () => void;
  now?(): number;
  storageBytes?: number;
}
export interface AdmittedWorkspace {
  workspace: ConnectedBuildWorkspace;
  peer: ConnectedBuildPeer;
  identity: string;
  authorize(): Promise<void>;
  authority: ConnectedBuildAuthority;
}
export interface FileState {
  path: string;
  sha256: string | null;
  revision: string | null;
  mode: number | null;
}
export interface PendingCommit {
  transferId: string;
  principalId: string;
  identity: string;
  digest: string;
  manifest: ConnectedBuildManifest;
  before: FileState[];
}
export interface OwnershipRecord {
  version: 1;
  identity: string;
  manifest: ConnectedBuildManifest | null;
  receipt: ConnectedBuildReceipt | null;
  pending: PendingCommit | null;
}
