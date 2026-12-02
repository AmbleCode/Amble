const ENVIRONMENT_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_NAMES = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Copy reviewed environment variables into the host process environment. The runtime
 * revalidates names and values instead of trusting the control reply; an invalid row is
 * skipped rather than allowed to mutate prototype properties or truncate a value.
 */
export function applyCloudEnvironmentVariables(
  variables: Readonly<Record<string, string>> | undefined,
  environment: NodeJS.ProcessEnv = process.env,
): string[] {
  if (!variables) return [];
  const applied: string[] = [];
  for (const [name, value] of Object.entries(variables)) {
    if (!ENVIRONMENT_NAME.test(name) || RESERVED_NAMES.has(name) || value.includes("\u0000"))
      continue;
    environment[name] = value;
    applied.push(name);
  }
  return applied;
}
