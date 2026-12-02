import { createGitPolicySource, type GitPolicySourcePorts } from "./policy-source.js";

/** Local checkout shares registry epochs; branch policy grants no child authority. */
export function createSubmoduleLifecycle(ports: GitPolicySourcePorts & { active(): boolean }) {
  const denied = (): never => {
    throw new Error("GIT_TOOLS_DENIED");
  };
  const stale = (): never => {
    throw new Error("GIT_TOOLS_SUBMODULE_STALE_SELECTION");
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
export type SubmoduleLifecycle = NonNullable<ReturnType<typeof createSubmoduleLifecycle>>;
