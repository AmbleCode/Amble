import type { LocalPublishManager } from "../../store-publishing/local-publish/index.js";

export interface CloudBuildFile {
  name: string;
  size: number;
  sha256: string;
}
export interface CloudBuildRuntime {
  kind: "node";
  entrypoint: string;
  args: string[];
}
export interface CloudBuildDatabase {
  kind: "postgres";
  isolation: "app";
  transport: "tls";
}
export type CloudBuildVisibility = "private" | "public";
export interface CloudBuildManifest {
  version: 1;
  projectKey: string;
  releaseId: string;
  mode: "server" | "static";
  files: readonly CloudBuildFile[];
  spaFallback: boolean;
  runtime?: CloudBuildRuntime;
  database?: CloudBuildDatabase;
}
export interface CloudBuildDeployment {
  deploymentId: string;
  releaseId: string;
  manifestSha256: string;
  visibility: CloudBuildVisibility;
  previewUrl: string;
  status: "uploaded" | "available";
}
export interface CloudBuildTransport {
  readonly accountId: string;
  readonly previewDomain: string;
  stage(input: {
    requestId: string;
    manifest: CloudBuildManifest;
    manifestSha256: string;
    signal?: AbortSignal;
  }): Promise<{ uploadId: string }>;
  upload(input: {
    uploadId: string;
    fileIndex: number;
    bytes: Uint8Array;
    sha256: string;
    signal?: AbortSignal;
  }): Promise<void>;
  activate(input: {
    uploadId: string;
    requestId: string;
    manifestSha256: string;
    visibility: CloudBuildVisibility;
    signal?: AbortSignal;
  }): Promise<CloudBuildDeployment>;
  inspect(input: { requestId: string; signal?: AbortSignal }): Promise<CloudBuildDeployment | null>;
  discard(input: { uploadId: string; signal?: AbortSignal }): Promise<void>;
  revoke(input: { deploymentId: string; requestId: string; signal?: AbortSignal }): Promise<void>;
}
export interface CloudBuildReviewInput {
  workspaceId: string;
  appId: string;
  releaseId: string;
  visibility?: CloudBuildVisibility;
  runtime?: CloudBuildRuntime;
  database?: CloudBuildDatabase;
}
export interface CloudBuildReview {
  approval: string;
  requestId: string;
  workspaceId: string;
  appId: string;
  releaseId: string;
  visibility: CloudBuildVisibility;
  manifestSha256: string;
  manifest: CloudBuildManifest;
  totalBytes: number;
  expiresAt: string;
}
export interface CloudBuildOptions {
  builds: Pick<LocalPublishManager, "withBuildRelease">;
  transport: CloudBuildTransport;
  /** Must check live publish.manage, exact project grants, and cloud account authority. */
  assertAuthorized(workspaceId: string, visibility: CloudBuildVisibility): void | Promise<void>;
  accountId(): Promise<string>;
  now?: () => number;
}
