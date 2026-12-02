import type { ProjectRegistry } from "../../../server/workspace-registry.js";

export type {
  ProjectGitPolicyUpdate,
  ProjectRemoteProtectionUpdate,
  StoredProjectGitPolicy,
} from "../../../server/workspace-registry.js";

/** Project-policy persistence now lives on ProjectRegistry itself; each method stays optional. */
export type ProjectPolicyCapabilities = Pick<
  ProjectRegistry,
  | "readGitPolicy"
  | "compareAndSetGitPolicy"
  | "readRemoteProtection"
  | "compareAndSetRemoteProtection"
  | "readRemoteTagProtection"
  | "compareAndSetRemoteTagProtection"
>;

export type PolicyProjectRegistry = ProjectRegistry;
