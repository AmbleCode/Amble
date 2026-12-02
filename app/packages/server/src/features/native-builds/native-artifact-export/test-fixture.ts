import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import type { NativeArtifactExportInspection } from "@getpaseo/protocol/native-artifact-export";
import { createNativeArtifactExportService } from "./service.js";
import type { IosArtifactExportPort, ResolvedIosArtifactExportContext } from "./types.js";

export async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-export-test-"));
  const root = path.join(directory, "project");
  await mkdir(path.join(root, "ios", "App.xcodeproj"), { recursive: true });
  const source = { serverId: "windows", projectId: "source-project", workspaceId: "source" };
  const target = { serverId: "mac", projectId: "mac-project", workspaceId: "target" };
  const receipt = {
    version: 1 as const,
    source,
    target,
    transferId: "sync",
    digest: "a".repeat(64),
    files: 1,
    totalBytes: 1,
    acknowledgedAt: new Date().toISOString(),
  };
  const selection = {
    selectionId: "selection",
    revision: "selection-v1",
    nativeTargetId: "ios-app",
    scheme: "App",
    configuration: "Release" as const,
    profileRevision: null,
  };
  const controller = new AbortController();
  let allowed = true;
  const authority = {
    principalId: "owner",
    signal: controller.signal,
    source: {},
    current: () => allowed && !controller.signal.aborted,
    authorize: async () => allowed,
  };
  const context: ResolvedIosArtifactExportContext = {
    scope: { source, target, nativeTargetId: "ios-app" },
    workspace: { root, revision: "root-v1" },
    sourceReceipt: receipt,
    verifiedSourceDigest: receipt.digest,
    selection,
    method: "development",
    projectPath: "ios/App.xcodeproj",
    signal: controller.signal,
    current: authority.current,
    authorize: authority.authorize,
  };
  const inspection: NativeArtifactExportInspection = {
    scope: context.scope,
    intent: "ios-signed-export",
    sourceDigest: receipt.digest,
    selection,
    method: "development",
    requirements: [
      {
        id: "signing",
        status: "unknown",
        code: "NATIVE_EXPORT_SIGNING_REQUIRED",
        recoveryId: "show-signing-setup",
      },
    ],
    reviewId: "review",
    planDigest: "b".repeat(64),
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    canExport: true,
  };
  const output = path.join(directory, "output");
  await mkdir(output, { mode: 0o700 });
  let exports = 0,
    releases = 0;
  const exporter: IosArtifactExportPort = {
    async inspect() {
      return structuredClone(inspection);
    },
    async export() {
      exports++;
      const bytes = Buffer.from("fixture-signed-output");
      await writeFile(path.join(output, "app.ipa"), bytes);
      return {
        outputRoot: output,
        relativePath: "app.ipa",
        fileName: "app.ipa",
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        signing: { verified: true, teamId: "TEAM1" },
        toolchain: { xcodeVersion: "27.0", buildVersion: "18A1", fastlaneVersion: "2.228.0" },
      };
    },
  };
  const options = {
    serverId: "mac",
    directory: path.join(directory, "journal"),
    resolveWorkspace: async () => ({
      projectId: target.projectId,
      workspaceId: target.workspaceId,
      root,
      revision: "root-v1",
    }),
    resolveSelection: async () => ({ selection, projectPath: context.projectPath }),
    verifyTargetReceipt: async () => receipt,
    acquireMutation: async () => () => {
      releases++;
    },
    exporter: () => exporter,
  };
  const service = createNativeArtifactExportService(options);
  return {
    directory,
    root,
    source,
    target,
    receipt,
    selection,
    context,
    inspection,
    controller,
    authority,
    exporter,
    service,
    options,
    get exports() {
      return exports;
    },
    get releases() {
      return releases;
    },
    deny() {
      allowed = false;
    },
    async close() {
      await service.dispose();
      await rm(directory, { recursive: true, force: true });
    },
  };
}
