// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { readAmbleEnv } from "@getpaseo/server/daemon-control";
import type { HubCredentialStore } from "./credentials.js";
import { HubCommandError } from "./error.js";
import { normalizeHubOrigin } from "./origin.js";

export interface HubAuthorityOptions {
  origin?: string;
  apiKey?: string;
}

interface ResolveHubInput {
  options: HubAuthorityOptions;
  env: Readonly<Record<string, string | undefined>>;
  credentials: HubCredentialStore;
}

/**
 * Hub has no built-in endpoint: Amble makes no Hub request until the person gives an origin,
 * so a fresh install never contacts a service it does not run.
 */
export function resolveHubOrigin(input: ResolveHubInput): string {
  const selectedOrigin =
    input.options.origin ??
    readAmbleEnv(input.env, "HUB_URL") ??
    input.credentials.active()?.origin;
  if (selectedOrigin === undefined || selectedOrigin.trim() === "") {
    throw new HubCommandError(
      "HUB_ORIGIN_REQUIRED",
      "No Hub is configured. Pass the Hub URL (for example `amble hub login <origin>`), set AMBLE_HUB_URL, or sign in to a Hub first.",
    );
  }
  return normalizeHubOrigin(selectedOrigin);
}

export function resolveHubCredential(input: ResolveHubInput & { origin: string }): string {
  const explicitCredential = input.options.apiKey ?? input.env.PASEO_HUB_API_KEY;
  if (explicitCredential !== undefined) return explicitCredential;
  const stored = input.credentials.get(input.origin);
  if (stored !== null) return stored.credential;
  throw new HubCommandError(
    "HUB_API_KEY_REQUIRED",
    `No stored Hub login matches ${input.origin}. Run \`amble hub login ${input.origin}\`, pass --api-key <secret>, or set PASEO_HUB_API_KEY.`,
  );
}
