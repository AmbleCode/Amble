/** Existing OpenCode histories stay on the installed major's fixed update recipe. */
export function usesLegacyOpenCodeUpdate(
  provider: string,
  version: string | null | undefined,
): boolean {
  return provider === "opencode" && /^1\.\d+\.\d+$/.test(version ?? "");
}
