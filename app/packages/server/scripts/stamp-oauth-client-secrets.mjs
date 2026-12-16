// Writes Amble's OAuth client secrets into the compiled server, from the build environment.
// Runs after tsc, so a build without the variable ships the empty module. Never prints a value.
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const GOOGLE_SECRET_ENV = "AMBLE_GOOGLE_OAUTH_CLIENT_SECRET";

export function stampOAuthClientSecrets({
  packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  env = process.env,
  log = console.log,
} = {}) {
  const target = path.join(
    packageRoot,
    "dist/server/features/connections/service-connections/oauth/packaged-secrets.js",
  );
  if (!existsSync(target)) throw new Error("Compiled packaged-secrets.js is missing.");
  const google = (env[GOOGLE_SECRET_ENV] ?? "").trim();
  if (!google) {
    log("Google sign-in: not included (no client secret in this build).");
    return false;
  }
  if (!/^[\x21-\x7e]{1,4096}$/.test(google)) {
    throw new Error(`${GOOGLE_SECRET_ENV} is not a single printable value.`);
  }
  writeFileSync(
    target,
    `export const PACKAGED_OAUTH_CLIENT_SECRETS = ${JSON.stringify({ google })};\n`,
  );
  log("Google sign-in: included.");
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  stampOAuthClientSecrets();
}
