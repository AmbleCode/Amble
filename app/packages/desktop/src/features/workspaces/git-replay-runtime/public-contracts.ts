import type * as PublicReplay from "@getpaseo/server/git-replay-runtime" with {
  "resolution-mode": "import",
};
import type {
  TrustedReplayEditorRuntime,
  GitReplayRuntimeDependency,
} from "@getpaseo/server/git-replay-runtime" with { "resolution-mode": "import" };
import type * as PublicWorker from "@getpaseo/server/daemon-worker-runtime" with {
  "resolution-mode": "import",
};
import type { DesktopReplayEntry, DesktopReplayRuntimeCandidate } from "./owner.js";

/** Narrow injected operations, derived from the actual public producer ABI. */
export type ServerReplayFacade = Pick<
  typeof PublicReplay,
  | "replayRuntimeIdentity"
  | "replayArtifactHash"
  | "projectJobHelperPath"
  | "ensurePrivateDirectory"
  | "createExternalCommandProcessEnv"
  | "buildSelfNodeCommand"
  | "spawnOwnedPipedProcess"
>;

export interface DesktopTrustedReplayRuntime extends TrustedReplayEditorRuntime {
  selfNode: DesktopReplayRuntimeCandidate & {
    qualification: { nodeMode: true; identity: string };
  };
  verifyArchiveEntry(entry: DesktopReplayEntry): Promise<boolean>;
}

export interface DesktopReplayRuntime extends GitReplayRuntimeDependency {
  trustedRuntime(): Promise<DesktopTrustedReplayRuntime>;
  dispose(): Promise<void>;
}

export type ServerDaemonWorkerFacade = Pick<typeof PublicWorker, "runDaemonWorker">;

export async function loadServerReplayFacade(): Promise<ServerReplayFacade> {
  // Literal public import is fully typed. It is deferred until the fixed worker/
  // probe invokes it; Root must publish the package export before qualification.
  return import("@getpaseo/server/git-replay-runtime").catch(() => {
    throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  });
}

export async function loadServerDaemonWorkerFacade(): Promise<ServerDaemonWorkerFacade> {
  return import("@getpaseo/server/daemon-worker-runtime").catch(() => {
    throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
  });
}
