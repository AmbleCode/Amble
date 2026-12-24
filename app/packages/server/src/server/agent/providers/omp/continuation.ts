import { classifyProviderAccountFailure } from "../account-switching/index.js";
import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { lstat, opendir, realpath } from "node:fs/promises";
import path from "node:path";
import { resolveOmpDiagnosticPaths } from "./provider-config.js";
import { assertOmpAccountCommand } from "./account-command.js";

export const OMP_ACCOUNT_CONTINUATION_UNAVAILABLE = "OMP_ACCOUNT_CONTINUATION_UNAVAILABLE";
export const NATIVE_ACCOUNT_SERVICE_ENV = "AMBLE_NATIVE_ACCOUNT_SERVICE";
/** Keep native stderr/path details out of account errors and diagnostic logs. */
export function ompAccountLogger(logger: import("pino").Logger): import("pino").Logger {
  return new Proxy(logger, {
    get(target, key) {
      if (key === "child") return () => ompAccountLogger(target);
      const value = Reflect.get(target, key);
      if (typeof value !== "function") return value;
      if (["debug", "info", "warn", "error", "fatal", "trace"].includes(String(key)))
        return () => value.call(target, { nativeAccount: true }, "OMP native account diagnostic");
      return value.bind(target);
    },
  });
}

export function protectOmpAccountRuntime<T extends object>(session: T): T {
  const redactEvent = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(redactEvent);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        (key === "error" || key === "errorMessage") && typeof item === "string"
          ? ompAccountRuntimeError(item).message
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
                throw ompAccountRuntimeError(error);
              })
            : result;
        } catch (error) {
          throw ompAccountRuntimeError(error);
        }
      };
    },
  });
}

export function nativeAccountService(value: unknown): string | undefined {
  return typeof value === "string" && /^[a-z0-9][a-z0-9._-]{0,99}$/.test(value) ? value : undefined;
}

export function ompAgentDir(env: NodeJS.ProcessEnv = process.env): string {
  return resolveOmpDiagnosticPaths(env).agentDir;
}

export function ompHomeKey(home: string): string {
  const normalized = path.resolve(home);
  return createHash("sha256")
    .update(process.platform === "win32" ? normalized.toLowerCase() : normalized)
    .digest("hex");
}

/** Empty overlays defeat inherited and dotenv API-key fallbacks without copying secrets. */
export function ompAccountEnvironment(
  home: string,
  service: string,
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  if (!path.isAbsolute(home) || !nativeAccountService(service))
    throw new Error("OMP_ACCOUNT_AUTH_UNSUPPORTED: Choose a supported native model service.");
  // Native PI_CONFIG_DIR is joined to os.homedir(), not resolved as an absolute
  // path. Different Windows volumes cannot express this isolated config root.
  const configDir = path.relative(homedir(), path.join(home, "config"));
  if (path.isAbsolute(configDir))
    throw new Error(
      "OMP_ACCOUNT_AUTH_UNSUPPORTED: This account directory cannot isolate native configuration.",
    );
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
    OMP_AGENT_DIR: path.resolve(home),
    OMP_SESSION_DIR: path.join(home, "sessions"),
    OMP_PROFILE: "default",
    PI_PROFILE: "default",
    PI_CONFIG_DIR: configDir,
    OMP_AUTH_BROKER_URL: "",
    OMP_AUTH_BROKER_TOKEN: "",
    [NATIVE_ACCOUNT_SERVICE_ENV]: service,
  };
}

export function ompCliIdentity(
  env: NodeJS.ProcessEnv,
  service?: string,
  command?: readonly string[],
) {
  try {
    assertOmpAccountCommand(command ?? []);
  } catch {
    return undefined;
  }
  const selected = nativeAccountService(service ?? env[NATIVE_ACCOUNT_SERVICE_ENV]);
  if (
    !selected ||
    env.AMBLE_NATIVE_ACCOUNT_VERIFIED !== "1" ||
    env.OMP_AUTH_BROKER_URL?.trim() ||
    env.AMBLE_DIRECT_PI_PROVIDER?.trim() ||
    env.AMBLE_DIRECT_PI_KEY_ENV?.trim() ||
    Object.entries(env).some(
      ([key, value]) =>
        /(?:API_KEY|AUTH_TOKEN|OAUTH_TOKEN|ACCESS_TOKEN)$/.test(key) && !!value?.trim(),
    )
  )
    return undefined;
  return {
    cliAccountSource: "omp" as const,
    cliAccountService: selected,
    cliAccountKey: ompHomeKey(ompAgentDir(env)),
  };
}

export function assertOmpContinuationState(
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
  throw ompAccountContinuationError();
}

export type OmpContinuationResolver = (input: {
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

function parseOmpSessionHeader(
  text: string,
): { type?: string; id?: string; cwd?: string } | undefined {
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const record = JSON.parse(line);
    if (record.type === "session") return record;
    if (record.type !== "title" && record.type !== "session_info") return undefined;
  }
  return undefined;
}

/** Parse only a bounded native header; no credential file is accessed. */
export function checkedOmpSessionFile(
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
    // OMP permits title/session_info records before its session header.
    const complete = bytes === buffer.length ? text.slice(0, text.lastIndexOf("\n")) : text;
    const header = parseOmpSessionHeader(complete);
    if (!header) return null;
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

export function ompAccountContinuationError(): Error {
  return new Error(
    `${OMP_ACCOUNT_CONTINUATION_UNAVAILABLE}: Restore this conversation's original account and retry.`,
  );
}

export function ompAccountRuntimeError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  const failure = classifyProviderAccountFailure(message);
  let reason =
    "The selected account could not reopen or operate this conversation. Restore its original account and retry.";
  if (failure === "usage") reason = "The selected account reached its usage limit.";
  else if (failure === "rate") reason = "The selected account reached a rate limit.";
  else if (failure === "authentication") reason = "Authentication failed for the selected account.";
  return new Error(`${OMP_ACCOUNT_CONTINUATION_UNAVAILABLE}: ${reason}`);
}

async function retainedManagedOmpHomes(managedAccountRoot: string): Promise<string[]> {
  if (!path.isAbsolute(managedAccountRoot)) return [];
  const result: string[] = [];
  try {
    const root = await realpath(managedAccountRoot);
    const directory = await opendir(root);
    let inspected = 0;
    for await (const entry of directory) {
      if (++inspected > 1024) break;
      if (
        !entry.isDirectory() ||
        !/^cli-account-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entry.name)
      )
        continue;
      const candidate = path.join(managedAccountRoot, entry.name);
      const stat = await lstat(candidate);
      if (stat.isSymbolicLink()) continue;
      const canonical = await realpath(candidate);
      const parent = path.dirname(canonical);
      const sameRoot =
        process.platform === "win32"
          ? parent.toLowerCase() === root.toLowerCase()
          : parent === root;
      if (sameRoot && inside(root, canonical)) result.push(candidate);
    }
  } catch {
    // A missing/unreadable retained root does not broaden continuation authority.
  }
  return result;
}

/** Host-known homes and retained UUID children of the host-owned account root only. */
export function createOmpContinuationResolver(
  homes: () => readonly string[],
  managedAccountRoot?: string,
): OmpContinuationResolver {
  return async ({ homeKey, sessionId, sessionFile, cwd }) => {
    if (!/^[a-f0-9]{64}$/.test(homeKey)) throw ompAccountContinuationError();
    let home = homes().find((value) => ompHomeKey(value) === homeKey);
    if (!home && managedAccountRoot)
      home = (await retainedManagedOmpHomes(managedAccountRoot)).find(
        (value) => ompHomeKey(value) === homeKey,
      );
    if (!home) throw ompAccountContinuationError();
    const target = checkedOmpSessionFile(home, sessionId, sessionFile, cwd);
    if (!target) throw ompAccountContinuationError();
    return { path: target, home };
  };
}
