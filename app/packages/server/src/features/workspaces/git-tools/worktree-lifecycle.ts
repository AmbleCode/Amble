import { createGitPolicySource, type GitPolicySourcePorts } from "./policy-source.js";

/** Registered worktree source and targets share retained registry epochs. */
export function createWorktreeLifecycle(ports: GitPolicySourcePorts & { active(): boolean }) {
  const denied = (): never => {
    throw new Error("GIT_TOOLS_DENIED");
  };
  const stale = (): never => {
    throw new Error("GIT_TOOLS_STALE_WORKTREES");
  };
  const source = createGitPolicySource(
    ports,
    () => {
      if (!ports.active()) denied();
    },
    stale,
    denied,
  );
  if (!source) return undefined;
  return {
    dispose: source.dispose,
    async capture(workspaceId: string) {
      const selected = await source.read(workspaceId, async () => null);
      return { token: selected.sourceToken, assertCurrent: selected.assertCurrent };
    },
  };
}
export type WorktreeLifecycle = NonNullable<ReturnType<typeof createWorktreeLifecycle>>;
