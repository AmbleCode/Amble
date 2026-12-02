import path from "node:path";
import type {
  NativeBuildReadinessBinding,
  NativeBuildReadinessRequest,
  NativeBuildReadinessItemId,
} from "@getpaseo/protocol/native-build-readiness";
import type { ConnectedBuildReceipt } from "@getpaseo/protocol/connected-build";
import type {
  NativeBuildReadinessAuthority,
  NativeBuildReadinessInspectors,
  ResolvedNativeBuildReadinessContext,
} from "./types.js";
import { readinessRequirement } from "./checks.js";

export const inspectionId = "00000000-0000-4000-8000-000000000001";
export const peer = { serverId: "mac", projectId: "project", workspaceId: "workspace" };
export const binding: NativeBuildReadinessBinding = {
  source: peer,
  target: peer,
  sourceDigest: null,
  intent: { kind: "simulator-preview", nativeTargetId: "ios_target" },
};
export function authority(
  sessionId = "session",
  principalId = "owner",
): NativeBuildReadinessAuthority {
  return {
    sessionId,
    principalId,
    signal: new AbortController().signal,
    current: () => true,
    authorize: async () => true,
  };
}
export function context(
  root = path.resolve("readiness-project"),
  selected = binding,
): ResolvedNativeBuildReadinessContext {
  return {
    binding: structuredClone(selected),
    workspace: { ...peer, root, revision: "workspace-revision" },
    selection: {
      nativeTargetId: selected.intent.nativeTargetId,
      revision: "selection-revision",
      platform: "ios",
      configuration: "Debug",
      framework: "native",
      requiresSimulator: true,
      requiresSigning: false,
      requiresDesktopSession: false,
    },
    sourceReceipt: null,
    signal: new AbortController().signal,
    current: () => true,
    authorize: async () => true,
  };
}
export function request(
  selected = binding,
): Extract<NativeBuildReadinessRequest, { type: "native.build.readiness.inspect.request" }> {
  return {
    type: "native.build.readiness.inspect.request",
    requestId: "request",
    inspectionId,
    workspaceId: selected.target.workspaceId,
    binding: structuredClone(selected),
    sourceReceipt: null,
  };
}
export function receipt(selected: NativeBuildReadinessBinding): ConnectedBuildReceipt {
  return {
    version: 1,
    transferId: "transfer",
    digest: selected.sourceDigest!,
    source: selected.source,
    target: selected.target,
    files: 1,
    totalBytes: 4,
    acknowledgedAt: "2026-10-24T12:00:00.000Z",
  };
}
export function inspectors(): NativeBuildReadinessInspectors {
  return {
    inspectSource: async () => [readinessRequirement("source", "ready")],
    inspectNative: async () =>
      (
        [
          "macos",
          "native-target",
          "xcode",
          "xcode-first-launch",
          "simulator-runtime",
        ] satisfies NativeBuildReadinessItemId[]
      ).map((id) => readinessRequirement(id, "ready")),
    inspectProject: async () => [
      readinessRequirement("configuration", "ready"),
      readinessRequirement("project-dependencies", "ready"),
    ],
    inspectStorage: async () => [readinessRequirement("storage", "ready")],
  };
}
