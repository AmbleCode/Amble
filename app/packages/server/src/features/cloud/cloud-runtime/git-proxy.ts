import type { CloudRuntimeConfiguration } from "./reporter.js";

/**
 * Inside a cloud computer: routes `https://github.com/` git traffic through the control service's
 * git credential proxy. The computer receives only a git-only capability bound to itself; the
 * control service adds the real GitHub credential upstream.
 *
 * Applied through git's environment configuration (`GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_n`,
 * `GIT_CONFIG_VALUE_n`), so every agent, terminal and clone started afterwards inherits it without a
 * file in the person's home directory. Existing environment entries are kept.
 */

const CAPABILITY = /^Bearer agp1_[A-Za-z0-9_-]{43}$/u;
const ATTEMPT_TIMEOUT_MS = 10_000;
const RETRY_INTERVAL_MS = 30_000;
const RETRY_WINDOW_MS = 10 * 60 * 1000;

/** The proxy base for this computer: the control origin from the runtime endpoint. */
export function gitProxyBase(config: Pick<CloudRuntimeConfiguration, "computerId" | "endpoint">) {
  return `${new URL(config.endpoint).origin}/v1/cloud-git/${encodeURIComponent(config.computerId)}/github.com/`;
}

/** Environment entries that redirect github.com over HTTPS to the proxy with the capability. */
export function gitProxyEnvironment(
  config: Pick<CloudRuntimeConfiguration, "computerId" | "endpoint">,
  authorization: string,
  env: NodeJS.ProcessEnv,
): Record<string, string> {
  if (!CAPABILITY.test(authorization)) throw new Error("CLOUD_GIT_PROXY_CREDENTIAL_INVALID");
  const base = gitProxyBase(config);
  const existing = Number(env.GIT_CONFIG_COUNT ?? "0");
  const start = Number.isSafeInteger(existing) && existing >= 0 ? existing : 0;
  const entries: Array<[string, string]> = [
    [`url.${base}.insteadOf`, "https://github.com/"],
    [`http.${base}.extraHeader`, `Authorization: ${authorization}`],
  ];
  const result: Record<string, string> = { GIT_CONFIG_COUNT: String(start + entries.length) };
  entries.forEach(([key, value], index) => {
    result[`GIT_CONFIG_KEY_${start + index}`] = key;
    result[`GIT_CONFIG_VALUE_${start + index}`] = value;
  });
  return result;
}

/** Asks the control service for this computer's git capability. Null when the service has no
 * GitHub App configured (github.com then stays direct and public repositories still clone). */
export async function requestGitProxyCredential(
  config: CloudRuntimeConfiguration,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  const url = `${new URL(config.endpoint).origin}/v1/cloud-runtime/${encodeURIComponent(config.computerId)}/git/credential`;
  const response = await fetcher(url, {
    method: "POST",
    redirect: "error",
    headers: { authorization: `Bearer ${config.token}`, accept: "application/json" },
    signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
  });
  if (response.status === 503) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`CLOUD_GIT_PROXY_CREDENTIAL_HTTP_${response.status}`);
  }
  const body = (await response.json()) as { authorization?: unknown };
  if (typeof body.authorization !== "string" || !CAPABILITY.test(body.authorization))
    throw new Error("CLOUD_GIT_PROXY_CREDENTIAL_INVALID");
  return body.authorization;
}

export interface CloudGitProxyLogger {
  info(fields: object, message: string): void;
  warn(fields: object, message: string): void;
}

/**
 * Configures git for the proxy. The first attempt is awaited (bounded) so agents started at boot
 * inherit it; on failure it keeps retrying in the background for a while, and processes started
 * after a later success inherit it.
 */
export async function startCloudGitProxy(input: {
  config: CloudRuntimeConfiguration;
  env?: NodeJS.ProcessEnv;
  fetcher?: typeof fetch;
  logger: CloudGitProxyLogger;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}): Promise<void> {
  const env = input.env ?? process.env;
  const now = input.now ?? Date.now;
  const wait =
    input.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref()));
  const deadline = now() + RETRY_WINDOW_MS;
  const attempt = async (): Promise<boolean> => {
    try {
      const authorization = await requestGitProxyCredential(input.config, input.fetcher);
      if (authorization === null) {
        input.logger.info({}, "Cloud git proxy not offered; github.com stays direct");
        return true;
      }
      Object.assign(env, gitProxyEnvironment(input.config, authorization, env));
      input.logger.info({}, "Cloud git proxy configured for github.com");
      return true;
    } catch (error) {
      input.logger.warn(
        { error: error instanceof Error ? error.message : "unknown" },
        "Cloud git proxy credential unavailable",
      );
      return false;
    }
  };
  if (await attempt()) return;
  void (async () => {
    while (now() < deadline) {
      await wait(RETRY_INTERVAL_MS);
      if (await attempt()) return;
    }
  })();
}
