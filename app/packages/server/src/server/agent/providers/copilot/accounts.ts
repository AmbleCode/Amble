import { classifyProviderAccountFailure } from "../account-switching/index.js";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import type { NativeAccountProvider } from "@getpaseo/protocol/native-cli-accounts";
import type { ProviderRuntimeSettings } from "../../provider-launch-config.js";

export const COPILOT_ACCOUNT_DIAGNOSTICS = {
  CONTINUATION_UNAVAILABLE: "COPILOT_ACCOUNT_CONTINUATION_UNAVAILABLE",
  SETUP_UNAVAILABLE: "COPILOT_ACCOUNT_SETUP_UNAVAILABLE",
  COMMAND_CONFLICT: "COPILOT_ACCOUNT_COMMAND_CONFLICT",
  NATIVE_FAILURE: "COPILOT_ACCOUNT_NATIVE_FAILURE",
} as const;

export function copilotHome(env: NodeJS.ProcessEnv): string {
  return path.resolve(env.COPILOT_HOME?.trim() || path.join(homedir(), ".copilot"));
}

export function copilotHomeKey(home: string): string {
  const normalized = path.resolve(home);
  return createHash("sha256")
    .update(process.platform === "win32" ? normalized.toLowerCase() : normalized)
    .digest("hex");
}

const AUTH_OVERRIDES = [
  "COPILOT_GITHUB_TOKEN",
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "COPILOT_SDK_AUTH_TOKEN",
  "COPILOT_PROVIDER_TYPE",
  "COPILOT_PROVIDER_BASE_URL",
  "COPILOT_PROVIDER_API_KEY",
  "COPILOT_PROVIDER_BEARER_TOKEN",
  "COPILOT_PROVIDER_GHES_TOKEN",
  "COPILOT_PROVIDER_GHES_HOST",
  "COPILOT_PROVIDER_AZURE_API_VERSION",
  "COPILOT_PROVIDER_MODEL_ID",
  "COPILOT_PROVIDER_TRANSPORT",
  "COPILOT_PROVIDER_WIRE_API",
  "COPILOT_PROVIDER_WIRE_MODEL",
  "COPILOT_PROVIDER_API_KEY_COMMAND",
  "COPILOT_PROVIDER_HEADERS",
  "COPILOT_PROVIDERS_CONFIG",
] as const;

export function copilotCliIdentity(
  env: NodeJS.ProcessEnv,
): { cliAccountSource: NativeAccountProvider; cliAccountKey: string } | undefined {
  if (AUTH_OVERRIDES.some((key) => env[key]?.trim())) return undefined;
  return { cliAccountSource: "copilot", cliAccountKey: copilotHomeKey(copilotHome(env)) };
}

/** Apply LAST, after inherited settings and workspace launch environment. */
export function copilotAccountEnv(home: string): Record<string, string> {
  const selectedHome = path.resolve(home);
  return {
    ...Object.fromEntries(AUTH_OVERRIDES.map((key) => [key, ""])),
    COPILOT_HOME: selectedHome,
    GH_CONFIG_DIR: path.join(selectedHome, "gh"),
    COPILOT_AUTO_UPDATE: "false",
  };
}

/** CLI flags have higher precedence than COPILOT_HOME and environment auth. */
export function assertCopilotAccountCommand(args: readonly string[]): void {
  const forbidden = ["--config-dir", "--auth-token-env", "--no-auto-login", "--provider"];
  if (
    args.some(
      (arg) =>
        arg.startsWith("--provider-") ||
        forbidden.some((flag) => arg === flag || arg.startsWith(`${flag}=`)),
    )
  )
    throw new Error(
      `${COPILOT_ACCOUNT_DIAGNOSTICS.COMMAND_CONFLICT}: Remove conflicting Copilot account command options before signing in.`,
    );
}

export function copilotNativeFailure(raw?: string): Error {
  // Classify privately; only fixed text crosses the account boundary. Keep the
  // manager's quota/auth terms so native account Auto can advance safely.
  const failure = raw ?? "";
  let reason = "Copilot could not complete this operation. Check the selected account and retry.";
  if (classifyProviderAccountFailure(failure) === "usage")
    reason = "This Copilot account reached a usage limit. Select another account and retry.";
  else if (classifyProviderAccountFailure(failure) === "rate")
    reason = "This Copilot account reached a rate limit. Select another account and retry.";
  else if (classifyProviderAccountFailure(failure) === "authentication")
    reason = "Copilot account authentication failed. Sign in again or select another account.";
  return new Error(`${COPILOT_ACCOUNT_DIAGNOSTICS.NATIVE_FAILURE}: ${reason}`);
}

export function copilotCommandArgs(settings?: ProviderRuntimeSettings): string[] {
  const command = settings?.command;
  if (command?.mode === "replace") return command.argv.slice(1);
  if (command?.mode === "append") return command.args ?? [];
  return [];
}
