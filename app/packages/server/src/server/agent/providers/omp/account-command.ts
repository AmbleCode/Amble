import type { ProviderRuntimeSettings } from "../../provider-launch-config.js";

// These native options run after environment selection or select another
// profile, project, model source, configuration, or persisted conversation.
const accountOverrideFlags = new Set([
  "--api-key",
  "--profile",
  "--alias",
  "--config",
  "--agent-dir",
  "--config-dir",
  "--auth",
  "--auth-file",
  "--credential",
  "--credentials",
  "--credential-file",
  "--session",
  "--session-dir",
  "--resume",
  "-r",
  "--continue",
  "-c",
  "--fork",
  "--from-claude",
  "--from-codex",
  "--cwd",
  "--add-dir",
  "--allow-home",
  "--provider-session-id",
  "--prompt-cache-key",
  "--provider",
  "--model",
  "--models",
  "--smol",
  "--slow",
  "--plan",
  "--mode",
  "--no-session",
  "--",
]);

export function ompAccountCommandError(): Error {
  return new Error(
    "OMP_ACCOUNT_AUTH_UNSUPPORTED: The configured command overrides native account isolation. Use a command without account, model, project, or session overrides.",
  );
}

/** Validate only host-configured argv; trusted session options are appended later. */
export function assertOmpAccountCommand(argv: readonly string[]): void {
  if (!argv.length || !argv[0]?.trim()) throw ompAccountCommandError();
  for (const argument of argv.slice(1)) {
    const flag = argument.split("=", 1)[0];
    if (accountOverrideFlags.has(flag!) || /^(?:[A-Z_][A-Z0-9_]*=)/.test(argument))
      throw ompAccountCommandError();
  }
}

export function assertOmpAccountRuntimeSettings(settings?: ProviderRuntimeSettings): void {
  const command = settings?.command;
  if (command?.mode === "replace") assertOmpAccountCommand(command.argv);
  else if (command?.mode === "append") assertOmpAccountCommand(["omp", ...(command.args ?? [])]);
  else assertOmpAccountCommand(["omp"]);
}
