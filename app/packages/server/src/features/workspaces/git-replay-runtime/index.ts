/** Trusted local runtime composition only; these are not client RPC capabilities. */
import type { TrustedReplayEditorRuntime } from "../git-tools/index.js";
export {
  replayRuntimeIdentity,
  replayArtifactHash,
  validateReplayEditorRuntime,
  prepareReplayEditors,
  type ReplayArtifactHashOptions,
  type ReplayRuntimeArtifact,
  type ReplayRuntimeEntry,
  type ReplaySelfNodeReadiness,
  type TrustedReplayEditorRuntime,
} from "../git-tools/index.js";
export {
  spawnOwnedPipedProcess,
  projectJobHelperPath,
  type OwnedPipedProcess,
  type ProjectLaunchOptions,
} from "../../../utils/project-process.js";
export {
  createExternalCommandProcessEnv,
  buildSelfNodeCommand,
  type ProcessEnvRecord,
  type ExternalProcessEnv,
} from "../../../server/paseo-env.js";
export { ensurePrivateDirectory } from "../../../server/private-files.js";
export interface GitReplayRuntimeDependency {
  trustedRuntime(): Promise<TrustedReplayEditorRuntime>;
  dispose(): Promise<void>;
}
