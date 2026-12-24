import { classifyProviderAccountFailure } from "../account-switching/index.js";
import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export const PI_ACCOUNT_CONTINUATION_UNAVAILABLE = "PI_ACCOUNT_CONTINUATION_UNAVAILABLE";
export const NATIVE_ACCOUNT_SERVICE_ENV = "AMBLE_NATIVE_ACCOUNT_SERVICE";
/** Keep native stderr/path details out of account errors and diagnostic logs. */
export function piAccountLogger(logger: import("pino").Logger): import("pino").Logger {
  return new Proxy(logger, {
    get(target, key) {
      if (key === "child") return () => piAccountLogger(target);
      const value = Reflect.get(target, key);
      if (typeof value !== "function") return value;
      if (["debug", "info", "warn", "error", "fatal", "trace"].includes(String(key)))
        return () => value.call(target, { nativeAccount: true }, "Pi native account diagnostic");
      return value.bind(target);
    },
  });
}

export function protectPiAccountRuntime<T extends object>(session: T): T {
  const redactEvent = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(redactEvent);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        (key === "error" || key === "errorMessage") && typeof item === "string"
          ? piAccountRuntimeError(item).message
          : redactEvent(item),
      ]),
    );
  };
  return new Proxy(session, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (typeof value !== "function") return value;
      if (key === "onEvent")
        return (callback: (event: unknown) => void) =>
          value.call(target, (event: unknown) => callback(redactEvent(event)));
      return (...args: unknown[]) => {
        try {
          const result = value.apply(target, args);
          return result instanceof Promise
            ? result.catch((error: unknown) => {
                throw piAccountRuntimeError(error);
              })
            : result;
        } catch (error) {
          throw piAccountRuntimeError(error);
        }
      };
    },
  });
}

export function nativeAccountService(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-z0-9][a-z0-9._-]{0,99}$/.test(value) ? value : undefined;
}

export function piAgentDir(env: NodeJS.ProcessEnv = process.env): string {
  const value = env.PI_CODING_AGENT_DIR?.trim();
  let directory = value || path.join(homedir(), ".pi", "agent");
  if (value === "~") directory = homedir();
  else if (value?.startsWith("~/") || value?.startsWith("~\\"))
    directory = path.join(homedir(), value.slice(2));
  return path.resolve(directory);
}

export function piHomeKey(home: string): string {
  const normalized = path.resolve(home);
  return createHash("sha256")
    .update(process.platform === "win32" ? normalized.toLowerCase() : normalized)
    .digest("hex");
}

/** Empty overlays defeat inherited and dotenv API-key fallbacks without copying secrets. */
export function piAccountEnvironment(
  home: string,
  service: string,
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  if (!path.isAbsolute(home) || !nativeAccountService(service))
    throw new Error("PI_ACCOUNT_AUTH_UNSUPPORTED: Choose a supported native model service.");
  const overlay: Record<string, string> = {};
  for (const key of Object.keys(env)) {
    if (/(?:API_KEY|AUTH_TOKEN|OAUTH_TOKEN|ACCESS_TOKEN)$/.test(key)) overlay[key] = "";
  }
  for (const key of [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "OPENAI_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_API_KEY",
    "COPILOT_GITHUB_TOKEN",
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "AMBLE_DIRECT_PI_PROVIDER",
    "AMBLE_DIRECT_PI_KEY_ENV",
  ])
    overlay[key] = "";
  return {
    ...overlay,
    PI_CODING_AGENT_DIR: path.resolve(home),
    PI_CODING_AGENT_SESSION_DIR: path.join(home, "sessions"),
    [NATIVE_ACCOUNT_SERVICE_ENV]: service,
  };
}

export function piCliIdentity(env: NodeJS.ProcessEnv, service?: string) {
  const selected = nativeAccountService(service ?? env[NATIVE_ACCOUNT_SERVICE_ENV]);
  if (
    !selected ||
    env.AMBLE_NATIVE_ACCOUNT_VERIFIED !== "1" ||
    env.AMBLE_DIRECT_PI_PROVIDER?.trim() ||
    env.AMBLE_DIRECT_PI_KEY_ENV?.trim() ||
    Object.entries(env).some(
      ([key, value]) =>
        /(?:API_KEY|AUTH_TOKEN|OAUTH_TOKEN|ACCESS_TOKEN)$/.test(key) && !!value?.trim(),
    )
  )
    return undefined;
  return {
    cliAccountSource: "pi" as const,
    cliAccountService: selected,
    cliAccountKey: piHomeKey(piAgentDir(env)),
  };
}

export function assertPiContinuationState(
  state: { sessionId: string; sessionFile?: string | null },
  expected: { sessionId: string; sessionFile: string },
): void {
  try {
    if (
      state.sessionId === expected.sessionId &&
      state.sessionFile &&
      realpathSync(state.sessionFile) === realpathSync(expected.sessionFile)
    )
      return;
  } catch {
    /* Native fallback to a replacement session is never continuation. */
  }
  throw piAccountContinuationError();
}

export type PiContinuationResolver = (input: {
  homeKey: string;
  sessionId: string;
  sessionFile: string;
  cwd: string;
}) => Promise<{ path: string; home: string }>;

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

/** Parse only a bounded native header; no credential file is accessed. */
export function checkedPiSessionFile(
  home: string,
  sessionId: string,
  sessionFile: string,
  cwd: string,
): string | null {
  if (!sessionId || sessionId.length > 128 || !path.isAbsolute(sessionFile)) return null;
  let descriptor: number | undefined;
  try {
    const canonicalHome = realpathSync(home);
    const sessions = realpathSync(path.join(home, "sessions"));
    const target = realpathSync(sessionFile);
    const project = realpathSync(cwd);
    if (!inside(canonicalHome, sessions) || !inside(sessions, target) || !target.endsWith(".jsonl"))
      return null;
    descriptor = openSync(target, "r");
    if (!fstatSync(descriptor).isFile()) return null;
    const buffer = Buffer.alloc(65536);
    const bytes = readSync(descriptor, buffer, 0, buffer.length, 0);
    const text = buffer.subarray(0, bytes).toString("utf8");
    const newline = text.indexOf("\n");
    if (newline < 0 && bytes === buffer.length) return null;
    const header = JSON.parse(newline < 0 ? text : text.slice(0, newline));
    if (header.type !== "session" || header.id !== sessionId || typeof header.cwd !== "string")
      return null;
    const recorded = realpathSync(header.cwd);
    const sameProject =
      process.platform === "win32"
        ? recorded.toLowerCase() === project.toLowerCase()
        : recorded === project;
    return sameProject ? target : null;
  } catch {
    return null;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
}

export function piAccountContinuationError(): Error {
  return new Error(
    `${PI_ACCOUNT_CONTINUATION_UNAVAILABLE}: Restore this conversation's original account and retry.`,
  );
}

export function piAccountRuntimeError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  const failure = classifyProviderAccountFailure(message);
  let reason =
    "The selected account could not reopen or operate this conversation. Restore its original account and retry.";
  if (failure === "usage") reason = "The selected account reached its usage limit.";
  else if (failure === "rate") reason = "The selected account reached a rate limit.";
  else if (failure === "authentication") reason = "Authentication failed for the selected account.";
  return new Error(`${PI_ACCOUNT_CONTINUATION_UNAVAILABLE}: ${reason}`);
}

/** Origins come exclusively from the host registry, including retained removed homes. */
export function createPiContinuationResolver(
  homes: () => readonly string[],
): PiContinuationResolver {
  return async ({ homeKey, sessionId, sessionFile, cwd }) => {
    const home = /^[a-f0-9]{64}$/.test(homeKey)
      ? homes().find((value) => piHomeKey(value) === homeKey)
      : undefined;
    if (!home) throw piAccountContinuationError();
    const target = checkedPiSessionFile(home, sessionId, sessionFile, cwd);
    if (!target) throw piAccountContinuationError();
    return { path: target, home };
  };
}
