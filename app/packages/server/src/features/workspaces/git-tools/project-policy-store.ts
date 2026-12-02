import {
  GitToolsProjectGitPolicySchema,
  type GitToolsOperation,
  type GitToolsBranchProtection,
} from "@getpaseo/protocol/git-tools";
import type { ProjectPolicyCapabilities } from "./registry-capabilities.js";
import { createGitPolicySource, type GitPolicySourcePorts } from "./policy-source.js";

type Operation = Extract<GitToolsOperation, { kind: "projectGitPolicySet" }>;
interface Ports extends GitPolicySourcePorts {
  projects: GitPolicySourcePorts["projects"] & ProjectPolicyCapabilities;
  active(): boolean;
  owner(): boolean;
}
function denied(): never {
  throw new Error("GIT_TOOLS_DENIED");
}
function unavailable(): never {
  throw new Error("GIT_TOOLS_PROJECT_POLICY_UNAVAILABLE");
}
function stale(): never {
  throw new Error("GIT_TOOLS_PROJECT_POLICY_STALE");
}

export function createProjectGitPolicyStore(ports: Ports) {
  if (!ports.projects.readGitPolicy || !ports.projects.compareAndSetGitPolicy) return undefined;
  const source = createGitPolicySource(
    ports,
    () => {
      if (!ports.active()) denied();
    },
    unavailable,
    denied,
  );
  if (!source) return undefined;
  const read = async (workspaceId: string) => {
    const current = await source.read(workspaceId, (projectId, rootPath) =>
      ports.projects.readGitPolicy!(projectId, rootPath),
    );
    const page = GitToolsProjectGitPolicySchema.parse({
      workspaceId,
      projectId: current.projectId,
      revision: current.value?.revision ?? null,
      entries: current.value?.entries ?? [],
      source: "host-owner",
    });
    return { ...current, page };
  };
  const manage = () => {
    if (!ports.active()) denied();
    if (!ports.owner()) throw new Error("GIT_TOOLS_OWNER_REQUIRED");
  };
  const confirm = async (workspaceId: string, selected: Awaited<ReturnType<typeof read>>) => {
    const current = await read(workspaceId);
    if (
      selected.sourceToken !== current.sourceToken ||
      JSON.stringify(selected.page) !== JSON.stringify(current.page)
    )
      stale();
    selected.assertCurrent();
    current.assertCurrent();
    return current.assertCurrent;
  };
  const thisStore = {
    dispose: source.dispose,
    read,
    confirm,
    async set(workspaceId: string, operation: Operation, authorize: () => Promise<void>) {
      manage();
      const selected = await read(workspaceId);
      if (
        selected.projectId !== operation.projectId ||
        selected.page.revision !== operation.expectedRevision
      )
        stale();
      const authorizeWrite = async () => {
        manage();
        await authorize();
        manage();
      };
      const written = await source.set(
        workspaceId,
        operation.projectId,
        selected.sourceToken,
        authorizeWrite,
        (rootPath, admitWrite) =>
          ports.projects.compareAndSetGitPolicy!({
            projectId: operation.projectId,
            rootPath,
            expectedRevision: operation.expectedRevision,
            entries: operation.entries,
            authorize: admitWrite,
          }),
      );
      try {
        const current = await read(workspaceId);
        manage();
        if (
          !current.page.revision ||
          current.page.revision !== written.revision ||
          current.page.revision === operation.expectedRevision ||
          JSON.stringify(current.page.entries) !== JSON.stringify(operation.entries)
        )
          throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
        return current;
      } catch {
        throw new Error("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
      }
    },
    async protection(workspaceId: string, ref: string): Promise<GitToolsBranchProtection> {
      if (!ref.startsWith("refs/heads/"))
        return { status: "unknown", source: null, revision: null };
      const current = await read(workspaceId);
      const entry = current.page.entries.find((value) => value.ref === ref);
      return entry
        ? { status: entry.status, source: "project-policy", revision: current.page.revision }
        : { status: "unknown", source: null, revision: null };
    },
    async admitBranchMutation(workspaceId: string, ref: string) {
      const selected = await read(workspaceId);
      const entry = selected.page.entries.find((value) => value.ref === ref);
      if (entry?.status !== "unprotected")
        throw new Error(
          entry?.status === "protected"
            ? "GIT_TOOLS_BRANCH_PROTECTED"
            : "GIT_TOOLS_BRANCH_PROTECTION_UNKNOWN",
        );
      return {
        assertCurrent: selected.assertCurrent,
        async confirm() {
          return confirm(workspaceId, selected);
        },
      };
    },
  };
  return thisStore;
}
export type ProjectGitPolicyStore = NonNullable<ReturnType<typeof createProjectGitPolicyStore>>;
