import type { StorePlatform } from "@getpaseo/protocol/store-submission";

export interface AppIdentityEnvironment {
  join(...parts: string[]): string;
  readTextFile(path: string): string | null;
  writeTextFile(path: string, content: string): void;
}

export type AppIdentitySaveResult =
  | { status: "saved"; message: string }
  | { status: "invalid"; message: string };

const APP_CONFIG_FILE = "app.json";

// Google Play package names forbid hyphens and start each segment with a letter.
const ANDROID_PACKAGE_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
// Apple bundle identifiers allow alphanumerics, hyphens and periods.
const IOS_BUNDLE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9-]*(\.[a-zA-Z0-9][a-zA-Z0-9-]*)+$/;

function configPath(env: AppIdentityEnvironment, cwd: string): string {
  return env.join(cwd, APP_CONFIG_FILE);
}

function validate(platform: StorePlatform, identifier: string): string | null {
  const pattern = platform === "android" ? ANDROID_PACKAGE_PATTERN : IOS_BUNDLE_PATTERN;
  if (!pattern.test(identifier)) {
    return platform === "android"
      ? "Use a package name like com.yourcompany.app. Segments start with a letter and use letters, digits or underscores."
      : "Use a bundle identifier like com.yourcompany.app. Use letters, digits, hyphens and periods.";
  }
  return null;
}

/**
 * Write the project's own store identity into `app.json`: `expo.android.package`
 * for Google Play or `expo.ios.bundleIdentifier` for the App Store. The rest of the
 * Expo config is preserved, and only the identifier is ever returned.
 */
export function saveAppIdentity(
  env: AppIdentityEnvironment,
  input: { cwd: string; platform: StorePlatform; identifier: string },
): AppIdentitySaveResult {
  const identifier = input.identifier.trim();
  const invalid = validate(input.platform, identifier);
  if (invalid) return { status: "invalid", message: invalid };

  const path = configPath(env, input.cwd);
  const raw = env.readTextFile(path);
  if (raw === null) {
    return {
      status: "invalid",
      message:
        "No app.json was found in this project. Create one, or set the identity with app.config.js.",
    };
  }
  let parsed: Record<string, unknown>;
  try {
    const value = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return { status: "invalid", message: "app.json does not contain a JSON object." };
    }
    parsed = value as Record<string, unknown>;
  } catch {
    return { status: "invalid", message: "app.json is not valid JSON. Fix it, then try again." };
  }

  const expo = (parsed.expo as Record<string, unknown> | undefined) ?? {};
  parsed.expo = expo;
  if (input.platform === "android") {
    expo.android = {
      ...(expo.android as Record<string, unknown> | undefined),
      package: identifier,
    };
    env.writeTextFile(path, `${JSON.stringify(parsed, null, 2)}\n`);
    return {
      status: "saved",
      message: `Saved ${identifier} as expo.android.package in app.json.`,
    };
  }
  expo.ios = {
    ...(expo.ios as Record<string, unknown> | undefined),
    bundleIdentifier: identifier,
  };
  env.writeTextFile(path, `${JSON.stringify(parsed, null, 2)}\n`);
  return {
    status: "saved",
    message: `Saved ${identifier} as expo.ios.bundleIdentifier in app.json.`,
  };
}
