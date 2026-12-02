import { readAmbleEnv } from "../../../utils/amble-env.js";
export interface HostAccountLaunch {
  email: string;
  password: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Operator-supplied headless host account credentials.
 *
 * This is an internal deployment setting for a daemon with no desktop main
 * process (for example the container image). It is inert unless both values are
 * present at launch: no default, no persisted copy and no client-supplied value
 * ever grants it. The password stays in this process and is never logged.
 */
export function resolveHostAccountLaunch(env: NodeJS.ProcessEnv): HostAccountLaunch | undefined {
  const email = readAmbleEnv(env, "HOST_ACCOUNT_EMAIL")?.trim();
  const password = readAmbleEnv(env, "HOST_ACCOUNT_PASSWORD");
  if (!email || !password) return undefined;
  if (!EMAIL.test(email) || email.length > 320) return undefined;
  if (password.length < 1 || password.length > 1024) return undefined;
  return { email, password };
}
