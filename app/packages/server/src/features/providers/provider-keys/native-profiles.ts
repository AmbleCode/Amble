import path from "node:path";
import type { NativeAccountProvider } from "@getpaseo/protocol/native-cli-accounts";
import { copilotAccountEnv } from "../../../server/agent/providers/copilot/index.js";
import { openCodeAccountEnv } from "../../../server/agent/providers/opencode/index.js";
import { ompAccountEnvironment } from "../../../server/agent/providers/omp/index.js";

/** Windows Git snapshot path limits do not support ordinary managed roots yet. */
export function managedNativeAccountProviders(
  platform: NodeJS.Platform = process.platform,
): readonly NativeAccountProvider[] {
  return [
    "codex",
    "claude",
    "copilot",
    "omp",
    ...(platform === "win32" ? [] : ["opencode" as const]),
  ];
}
export const MANAGED_NATIVE_ACCOUNT_PROVIDERS = managedNativeAccountProviders();

export function nativeAccountEnvironment(
  provider: NativeAccountProvider,
  home: string,
  service?: string,
): Record<string, string> {
  if (provider === "opencode" && service === "openai") return openCodeAccountEnv(home, service);
  if (provider === "copilot") return copilotAccountEnv(home);
  if (provider === "omp" && service) return ompAccountEnvironment(home, service);
  if (provider === "claude")
    return {
      CLAUDE_CONFIG_DIR: home,
      CLAUDE_SECURESTORAGE_CONFIG_DIR: home,
      CLAUDE_CODE_ENVIRONMENT: "production",
      CLAUDE_CODE_CUSTOM_OAUTH_URL: "",
      CLAUDE_CODE_OAUTH_CLIENT_ID: "",
      ANTHROPIC_API_KEY: "",
      ANTHROPIC_AUTH_TOKEN: "",
      CLAUDE_CODE_OAUTH_TOKEN: "",
      ANTHROPIC_BASE_URL: "",
      CLAUDE_CODE_USE_BEDROCK: "",
      CLAUDE_CODE_USE_VERTEX: "",
      CLAUDE_CODE_USE_FOUNDRY: "",
      // The signed-in account token must never be paired with a Foundry (or other cloud) endpoint
      // named in the ambient environment.
      ANTHROPIC_FOUNDRY_RESOURCE: "",
      ANTHROPIC_FOUNDRY_BASE_URL: "",
      ANTHROPIC_FOUNDRY_API_KEY: "",
      ANTHROPIC_BEDROCK_BASE_URL: "",
      ANTHROPIC_VERTEX_BASE_URL: "",
      CLAUDE_CODE_API_KEY_HELPER: "",
      CLAUDE_CODE_PROJECT_DIR_NAME: "",
      ANTHROPIC_PROFILE: "",
      ANTHROPIC_FEDERATION_RULE_ID: "",
      ANTHROPIC_ORGANIZATION_ID: "",
      ANTHROPIC_CONFIG_DIR: path.join(home, "anthropic"),
      CLAUDE_CODE_OAUTH_TOKEN_FILE: "",
      CLAUDE_CODE_OAUTH_TOKEN_FD: "",
      ANTHROPIC_API_KEY_FD: "",
    };
  if (provider === "codex")
    return {
      CODEX_HOME: home,
      OPENAI_API_KEY: "",
      CODEX_API_KEY: "",
      CODEX_ACCESS_TOKEN: "",
      OPENAI_BASE_URL: "",
    };
  throw new Error("PROVIDER_ACCOUNT_UNSUPPORTED");
}
