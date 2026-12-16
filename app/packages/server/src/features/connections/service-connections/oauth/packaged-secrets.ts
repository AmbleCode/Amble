/**
 * Client secrets for Amble's own OAuth registrations. Always empty in source:
 * `scripts/stamp-oauth-client-secrets.mjs` replaces the compiled module in release
 * builds, from the build environment. Never put a value here.
 */
export const PACKAGED_OAUTH_CLIENT_SECRETS: { google?: string } = {};
