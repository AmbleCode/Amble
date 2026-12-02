import { createGitPolicySource, type GitPolicySourcePorts } from "./policy-source.js";

/** Settings reuse registered source epochs, without reading or granting branch policy. */
export function createGitSettingsLifecycle(ports: GitPolicySourcePorts & { active(): boolean }) {
  const fail = (): never => {
    throw new Error("GIT_TOOLS_SETTINGS_DENIED");
  };
  const source = createGitPolicySource(
    ports,
    () => {
      if (!ports.active()) fail();
    },
    fail,
    fail,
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
export type GitSettingsLifecycle = NonNullable<ReturnType<typeof createGitSettingsLifecycle>>;
