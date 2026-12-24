import { readFileSync, statSync } from "node:fs";

/** Public service configuration for the host process, never account credentials. */
export function accountAccessLaunchEnvironment(options: {
  packaged: boolean;
  configFile: string;
  env: NodeJS.ProcessEnv;
}): {
  AMBLE_ACCOUNT_ACCESS_URL: string;
  AMBLE_ACCOUNT_ACCESS_PUBLISHABLE_KEY: string;
} {
  // Empty values deliberately retire inherited dedicated settings on invalid configuration.
  const unavailable = { AMBLE_ACCOUNT_ACCESS_URL: "", AMBLE_ACCOUNT_ACCESS_PUBLISHABLE_KEY: "" };
  try {
    const explicit =
      !options.packaged &&
      (options.env.SUPABASE_URL !== undefined ||
        options.env.SUPABASE_PUBLISHABLE_KEY !== undefined);
    if (!explicit && statSync(options.configFile).size > 4096) return unavailable;
    const value = explicit
      ? { url: options.env.SUPABASE_URL, publishableKey: options.env.SUPABASE_PUBLISHABLE_KEY }
      : JSON.parse(readFileSync(options.configFile, "utf8"));
    if (
      !value ||
      Object.keys(value).sort().join(",") !== "publishableKey,url" ||
      !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(value.url ?? "") ||
      !/^sb_publishable_[A-Za-z0-9_-]{16,512}$/.test(value.publishableKey ?? "")
    )
      return unavailable;
    return {
      AMBLE_ACCOUNT_ACCESS_URL: value.url,
      AMBLE_ACCOUNT_ACCESS_PUBLISHABLE_KEY: value.publishableKey,
    };
  } catch {
    return unavailable;
  }
}
