import { classifyProviderAccountFailure } from "../account-switching/index.js";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { readdir, realpath, stat } from "node:fs/promises";
import { DIRECT_KEY_SOURCES } from "@amble/protocol/direct-key-sources";
import type { NativeAccountProvider } from "@amble/protocol/native-cli-accounts";
import type { Logger, Bindings, ChildLoggerOptions } from "pino";
import { resolveAmbleHome } from "../../../amble-home-compat.js";

// Root registers these fixed diagnostics in the shared protocol.
export const OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE =
  "OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE";
export const OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE =
  "OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE";
export const OPENCODE_ACCOUNT_SERVICE_MISMATCH = "OPENCODE_ACCOUNT_SERVICE_MISMATCH";
export const OPENCODE_ACCOUNT_RUNTIME_FAILED = "OPENCODE_ACCOUNT_RUNTIME_FAILED";

export function openCodeManagedService(env: NodeJS.ProcessEnv): string | undefined {
  return env.AMBLE_OPENCODE_ACCOUNT_HOME ? env.AMBLE_OPENCODE_ACCOUNT_SERVICE : undefined;
}
export function assertOpenCodeAccountModel(
  service: string | undefined,
  model?: string | null,
): void {
  if (service && model && !model.startsWith(`${service}/`))
    throw new Error(
      `${OPENCODE_ACCOUNT_SERVICE_MISMATCH}: Choose a model from this native account's service.`,
    );
}
export function openCodeAccountFailure(error: unknown): string {
  let value = "";
  try {
    if (error instanceof Error) value = error.message;
    else if (typeof error === "string") value = error;
    else value = JSON.stringify(error) ?? "";
  } catch {}
  if (classifyProviderAccountFailure(value) === "usage")
    return `${OPENCODE_ACCOUNT_RUNTIME_FAILED}: Native account quota exceeded (429). Choose another signed-in account, then send your message again.`;
  if (classifyProviderAccountFailure(value) === "rate")
    return `${OPENCODE_ACCOUNT_RUNTIME_FAILED}: Native account rate limit reached (429). Choose another signed-in account, then send your message again.`;
  if (classifyProviderAccountFailure(value) === "authentication")
    return `${OPENCODE_ACCOUNT_RUNTIME_FAILED}: Native account authentication failed (401). Sign in again or choose another account.`;
  return `${OPENCODE_ACCOUNT_RUNTIME_FAILED}: The native account request failed. Check the account and try again.`;
}
export function openCodeAccountRuntimeError(error: unknown): Error {
  // Do not attach a raw native cause: it can contain credentials and private paths.
  return new Error(openCodeAccountFailure(error));
}
/** Managed diagnostics preserve their level, without native objects, paths or transcripts. */
export function redactedOpenCodeAccountLogger(logger: Logger): Logger {
  const levels = new Set(["trace", "debug", "info", "warn", "error", "fatal"]);
  return new Proxy(logger, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (key === "child")
        return (bindings: Bindings, options?: ChildLoggerOptions<never>) =>
          redactedOpenCodeAccountLogger(target.child(bindings, options));
      if (typeof key === "string" && levels.has(key))
        return () =>
          value.call(
            target,
            { diagnosticCode: OPENCODE_ACCOUNT_RUNTIME_FAILED },
            "Managed OpenCode diagnostic",
          );
      return value;
    },
  });
}

export function openCodeAccountError(snapshot = false): Error {
  return new Error(
    `${snapshot ? OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE : OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE}: Restore the original OpenCode account to reopen this conversation with its history and file recovery.`,
  );
}

const credentialKeys = new Set([
  ...DIRECT_KEY_SOURCES.filter((source) => source.agent === "opencode").map((source) => source.env),
  "OPENCODE_AUTH_CONTENT",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "COPILOT_GITHUB_TOKEN",
  "AWS_PROFILE",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_SESSION_TOKEN",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "OPENAI_BASE_URL",
  "ANTHROPIC_BASE_URL",
]);

export function openCodeDataHome(env: NodeJS.ProcessEnv): string {
  return path.resolve(env.XDG_DATA_HOME || path.join(homedir(), ".local", "share"), "opencode");
}

export function openCodeHomeKey(home: string): string {
  const resolved = path.resolve(home);
  return createHash("sha256")
    .update(process.platform === "win32" ? resolved.toLowerCase() : resolved)
    .digest("hex");
}

/**
 * OpenCode v2 (seen on 2.4.1) answers a provider with a login saved in its own store even when
 * Amble's launch config supplies a different key, once that store also holds an OpenCode Zen
 * login. Nothing in the launch config overrides it, and v2 keeps imported logins in its
 * database. Amble key profiles therefore keep their conversations and logins in a private data
 * home that no person or other tool signs into. Conversations saved in the shared store before
 * this change stay there and cannot be reopened from a key profile.
 */
export function openCodeDirectKeyStorage(env: NodeJS.ProcessEnv): Record<string, string> {
  const dataHome = path.join(resolveAmbleHome(env), "opencode-key-data");
  // v2 opens an empty OPENCODE_DB as a literal path, so name the default database explicitly.
  return { XDG_DATA_HOME: dataHome, OPENCODE_DB: path.join(dataHome, "opencode", "opencode.db") };
}

export function openCodeDirectKeyConversationUnavailable(): Error {
  return new Error(
    `${OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE}: This conversation was saved in OpenCode's shared storage before Amble keys moved to their own storage. Start a new chat on the same project to continue the work.`,
  );
}

/** The shared conversation exists but could not be moved, so the chat stays retryable. */
export function openCodeDirectKeyMigrationFailed(reason: string): Error {
  return new Error(
    `${OPENCODE_ACCOUNT_CONTINUATION_UNAVAILABLE}: Amble could not move this conversation into the key profile's private storage (${reason}). Open the chat again to retry; if it still fails, start a new chat on the same project.`,
  );
}

/** Only the host account store supplies this root and service; no credentials are read. */
export function openCodeAccountEnv(home: string, service: string): Record<string, string> {
  if (!path.isAbsolute(home) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(service))
    throw openCodeAccountError();
  const root = path.resolve(home);
  return {
    ...Object.fromEntries([...credentialKeys].map((key) => [key, ""])),
    XDG_DATA_HOME: path.join(root, "data"),
    XDG_CONFIG_HOME: path.join(root, "config"),
    XDG_CACHE_HOME: path.join(root, "cache"),
    XDG_STATE_HOME: path.join(root, "state"),
    OPENCODE_CONFIG_DIR: path.join(root, "config", "opencode"),
    OPENCODE_CONFIG: "",
    OPENCODE_CONFIG_CONTENT: JSON.stringify({ enabled_providers: [service] }),
    OPENCODE_DB: "",
    AMBLE_OPENCODE_ACCOUNT_HOME: root,
    AMBLE_OPENCODE_ACCOUNT_SERVICE: service,
  };
}

/** Session overlays cannot substitute a managed login or ambient credentials. */
export function selectedOpenCodeAccountEnv(
  configured: NodeJS.ProcessEnv = {},
  overlay: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv {
  const result = { ...configured, ...overlay };
  const home = configured.AMBLE_OPENCODE_ACCOUNT_HOME;
  const service = configured.AMBLE_OPENCODE_ACCOUNT_SERVICE;
  if (!home || !service) return result;
  // Retain saved API-key SDK precedence if the explicit direct-key owner is used.
  if (result.AMBLE_DIRECT_OPENCODE_PROVIDER) {
    const pinned = { ...result, ...openCodeAccountEnv(home, service) };
    for (const key of [...credentialKeys, "OPENCODE_CONFIG", "OPENCODE_CONFIG_CONTENT"])
      pinned[key] = result[key];
    return pinned;
  }
  for (const key of Object.keys(result)) {
    if (
      credentialKeys.has(key) ||
      /(?:API_KEY|AUTH_TOKEN|ACCESS_TOKEN|SECRET_ACCESS_KEY)$/.test(key)
    )
      result[key] = "";
  }
  return { ...result, ...openCodeAccountEnv(home, service) };
}

/** Identity is service-specific. CLI-only identities must never join Automatic. */
export function openCodeCliIdentity(
  env: NodeJS.ProcessEnv,
  service?: string,
):
  | { cliAccountSource: NativeAccountProvider; cliAccountKey: string; cliAccountService: string }
  | undefined {
  const selected = service ?? env.AMBLE_OPENCODE_ACCOUNT_SERVICE;
  // Only this native OAuth service has an audited setup and continuation contract.
  if (selected !== "openai") return undefined;
  if (
    env.AMBLE_DIRECT_OPENCODE_PROVIDER ||
    env.OPENCODE_CONFIG ||
    (env.OPENCODE_CONFIG_CONTENT &&
      env.OPENCODE_CONFIG_CONTENT !==
        (env.AMBLE_OPENCODE_ACCOUNT_HOME
          ? JSON.stringify({ enabled_providers: [selected] })
          : "")) ||
    Object.keys(env).some(
      (key) =>
        (credentialKeys.has(key) ||
          /(?:API_KEY|AUTH_TOKEN|ACCESS_TOKEN|SECRET_ACCESS_KEY)$/.test(key)) &&
        Boolean(env[key]?.trim()),
    )
  )
    return undefined;
  return {
    cliAccountSource: "opencode",
    cliAccountKey: openCodeHomeKey(openCodeDataHome(env)),
    cliAccountService: selected,
  };
}

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

export async function checkedOpenCodeSession(
  session: { id?: unknown; directory?: unknown },
  sessionId: string,
  cwd: string,
): Promise<void> {
  try {
    if (
      !/^ses_[a-zA-Z0-9]{1,80}$/.test(sessionId) ||
      session.id !== sessionId ||
      typeof session.directory !== "string"
    )
      throw openCodeAccountError();
    const [project, recorded] = await Promise.all([realpath(cwd), realpath(session.directory)]);
    if (openCodeHomeKey(project) !== openCodeHomeKey(recorded)) throw openCodeAccountError();
  } catch {
    throw openCodeAccountError();
  }
}

export interface OpenCodeKnownHome {
  env: NodeJS.ProcessEnv;
}
/** The private managed root retains removed account directories for native recovery. */
export async function knownOpenCodeHomes(
  homes: () => readonly OpenCodeKnownHome[],
  managedAccountRoot?: string,
): Promise<OpenCodeKnownHome[]> {
  const result = [...homes()];
  if (managedAccountRoot) {
    for (const entry of await readdir(managedAccountRoot, { withFileTypes: true }).catch(
      () => [],
    )) {
      if (
        !entry.isDirectory() ||
        !/^cli-account-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entry.name)
      )
        continue;
      const env = openCodeAccountEnv(path.join(managedAccountRoot, entry.name), "openai");
      if (
        !result.some(
          (home) =>
            openCodeHomeKey(openCodeDataHome(home.env)) === openCodeHomeKey(openCodeDataHome(env)),
        )
      )
        result.push({ env });
    }
  }
  return result;
}
export type OpenCodeContinuationResolver = (input: {
  homeKey: string;
  sessionId: string;
  cwd: string;
}) => Promise<{ env: NodeJS.ProcessEnv; dataHome: string; database: string }>;

/** Resolve storage only in explicitly host-known homes. Never inspect auth or copy history. */
export function createOpenCodeContinuationResolver(
  homes: () => readonly OpenCodeKnownHome[],
  options: { managedAccountRoot?: string } = {},
): OpenCodeContinuationResolver {
  return async ({ homeKey, sessionId, cwd }) => {
    try {
      if (!/^[a-f0-9]{64}$/.test(homeKey) || !/^ses_[a-zA-Z0-9]{1,80}$/.test(sessionId))
        throw openCodeAccountError();
      const known = (await knownOpenCodeHomes(homes, options.managedAccountRoot)).find(
        ({ env }) => openCodeHomeKey(openCodeDataHome(env)) === homeKey,
      );
      if (!known) throw openCodeAccountError();
      const env = { ...known.env };
      const dataHome = await realpath(openCodeDataHome(env));
      if (env.AMBLE_OPENCODE_ACCOUNT_HOME) {
        const home = await realpath(env.AMBLE_OPENCODE_ACCOUNT_HOME);
        if (!inside(home, dataHome)) throw openCodeAccountError();
        if (options.managedAccountRoot && !inside(await realpath(options.managedAccountRoot), home))
          throw openCodeAccountError();
      }
      const configuredDb = env.OPENCODE_DB || "opencode.db";
      if (configuredDb === ":memory:") throw openCodeAccountError();
      const database = await realpath(path.resolve(dataHome, configuredDb));
      if (!inside(dataHome, database) || !(await stat(database)).isFile())
        throw openCodeAccountError();
      await realpath(cwd);
      return { env, dataHome, database };
    } catch {
      throw openCodeAccountError();
    }
  };
}
