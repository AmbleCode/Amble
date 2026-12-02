import type { Logger } from "pino";
import type {
  LocalPublishConfiguration,
  LocalPublishOperation,
  LocalPublishResult,
  LocalPublishSnapshot,
  LocalPublishRelease,
  LocalPublishAttempt,
  LocalPublishDownloadFile,
  LocalPublishDownloadChunk,
} from "@getpaseo/protocol/local-publish";
import type { PreviewTarget } from "@getpaseo/protocol/preview-target";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../server/workspace-registry.js";

export interface LocalPublishRuntime {
  port: number;
  runtimeId: string;
  releaseId: string;
}

/** Checked build output only; consumers never receive a filesystem path. */
export interface PublishedBuildSource {
  release: {
    releaseId: string;
    createdAt: string;
    mode: "static" | "server";
    spaFallback: boolean;
    files: ReadonlyArray<{ name: string; size: number; sha256: string }>;
  };
  assertCurrent(): Promise<void>;
  readFile(name: string, signal: AbortSignal): Promise<Uint8Array>;
}

export const LOCAL_PUBLISH_LIMITS = {
  appsPerHost: 32,
  appsPerWorkspace: 8,
  lifetimeIdsPerHost: 4096,
  lifetimeIdsPerWorkspace: 512,
  historyPerApp: 5,
  fileCount: 20_000,
  fileBytes: 64 * 1024 * 1024,
  downloadFileBytes: 512 * 1024 * 1024,
  artifactBytes: 1024 * 1024 * 1024,
  storedBytes: 4 * 1024 * 1024 * 1024,
  downloadFiles: 256,
  downloadChunkBytes: 32 * 1024,
  commandTimeoutMs: 30 * 60 * 1000,
  commandOutputBytes: 1024 * 1024,
  readinessTimeoutMs: 15_000,
  probeTimeoutMs: 2000,
  stopGraceMs: 2000,
  stopForceMs: 2000,
  httpTimeoutMs: 10_000,
  httpConnections: 64,
  fixedRuntimes: 32,
} as const;
export type LocalPublishLimits = { [K in keyof typeof LOCAL_PUBLISH_LIMITS]: number };

export interface LocalPublishStorage {
  read(): Promise<unknown | null>;
  write(state: unknown): Promise<void>;
}
export interface LocalPublishManagerOptions {
  paseoHome: string;
  workspaces: Pick<WorkspaceRegistry, "get" | "subscribeToMutations">;
  projects: Pick<ProjectRegistry, "get" | "subscribeToMutations">;
  assertAutomationAllowed(workspaceId: string): Promise<void>;
  logger: Pick<Logger, "info" | "warn" | "error">;
  now?: () => number;
  schedule?: (callback: () => void, delayMs: number) => () => void;
  storage?: LocalPublishStorage;
  limits?: Partial<LocalPublishLimits>;
  /** Durable viewer choices protect exact snapshots even while the host is offline. */
  isReleasePinned?(workspaceId: string, appId: string, releaseId: string): boolean;
}
export interface LocalPublishManager {
  withBuildRelease<T>(
    target: PreviewTarget,
    releaseId: string,
    assertAuthorized: () => void | Promise<void>,
    consume: (source: PublishedBuildSource) => Promise<T>,
  ): Promise<T>;
  manage(
    input: LocalPublishOperation,
    authority?: { assertAuthorized?: () => void },
  ): Promise<LocalPublishResult>;
  initialize(): Promise<void>;
  dispose(): Promise<void>;
  isConfiguredTarget(target: PreviewTarget): Promise<boolean>;
  interactivePreviewAvailable(target: PreviewTarget): Promise<boolean>;
  resolvePreviewRuntime(target: PreviewTarget): LocalPublishRuntime | null;
  ensureServing(target: PreviewTarget, assertAuthorized?: () => Promise<void>): Promise<void>;
  listPreviewTargets(includeBuildVersions?: boolean): Promise<
    Array<
      PreviewTarget & {
        title: string;
        buildVersion?: { appId: string; releaseId?: string; createdAt?: string };
      }
    >
  >;
  listDownloadFiles(target: PreviewTarget, releaseId?: string): Promise<LocalPublishDownloadFile[]>;
  readDownloadChunk(
    target: PreviewTarget,
    releaseId: string,
    fileId: string,
    offset: number,
    length: number,
  ): Promise<LocalPublishDownloadChunk>;
  subscribeTargetChanges(listener: (target: PreviewTarget) => void): () => void;
}

export interface ApprovedScope {
  projectId: string;
  cwd: string;
}
export interface ArtifactFile {
  name: string;
  size: number;
  sha256: string;
  modifiedAt: number;
  // Captured hashes fence each downloadable chunk without rehashing an installer
  // for every 32 KiB read. The aggregate artifact limit bounds their count.
  chunks?: string[];
  fileId?: string;
}
export interface StoredRelease extends LocalPublishRelease {
  config: LocalPublishConfiguration;
  scope: ApprovedScope;
  files: ArtifactFile[];
}
export interface StoredApp {
  config: LocalPublishConfiguration;
  revision: number;
  currentReleaseId: string | null;
  releases: StoredRelease[];
  retained: StoredRelease[];
  lastBuild: LocalPublishAttempt | null;
  servingEnabled: boolean;
  automaticBuildsPaused: boolean;
  nextBuildAt: string | null;
}
export interface StoredWorkspace {
  revision: number;
  scope: ApprovedScope;
  apps: Record<string, StoredApp>;
  retiredIds: string[];
  retained: StoredRelease[];
}
export interface StoredState {
  version: 1;
  workspaces: Record<string, StoredWorkspace>;
}
export interface OwnedRuntime extends LocalPublishRuntime {
  close(): Promise<void>;
  alive(): boolean;
}
export type { LocalPublishSnapshot };
