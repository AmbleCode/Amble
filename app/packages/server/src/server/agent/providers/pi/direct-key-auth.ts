import {
  mkdtemp,
  readdir,
  readFile,
  mkdir,
  rm,
  symlink,
  link,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DIRECT_KEY_SOURCES } from "@getpaseo/protocol/direct-key-sources";
import {
  OPENROUTER_ROUTING_ENV,
  OpenRouterRoutingConfigSchema,
  buildPiOpenRouterModelsConfig,
} from "@getpaseo/protocol/provider-config";

function agentDirectory(value: string): string {
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) return join(homedir(), value.slice(2));
  return resolve(value);
}

async function linkResource(
  from: string,
  to: string,
  links: Pick<typeof import("node:fs/promises"), "symlink" | "link">,
): Promise<void> {
  const directory = (await stat(from)).isDirectory();
  try {
    const type =
      directory && process.platform === "win32" ? "junction" : directory ? "dir" : "file";
    await links.symlink(from, to, type);
  } catch (error) {
    if (directory) throw error;
    await links.link(from, to);
  }
}

/**
 * Pi reads auth.json before environment variables. Give a Amble named-key
 * profile its own auth entry that resolves the key from the child environment.
 * The temporary directory contains no secret; user Pi resources remain linked
 * and sessions retain their normal storage location.
 */
function openRouterModelsConfig(env: Record<string, string>) {
  const raw = env[OPENROUTER_ROUTING_ENV]?.trim();
  if (!raw) return null;
  try {
    return buildPiOpenRouterModelsConfig(OpenRouterRoutingConfigSchema.parse(JSON.parse(raw)));
  } catch {
    throw new Error("OpenRouter routing config is invalid.");
  }
}

async function readExistingModelsConfig(path: string): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function mergeOpenRouterModelsConfig(
  existing: Record<string, unknown>,
  patch: { providers: { openrouter: Record<string, unknown> } },
): Record<string, unknown> {
  const providers =
    existing.providers &&
    typeof existing.providers === "object" &&
    !Array.isArray(existing.providers)
      ? (existing.providers as Record<string, unknown>)
      : {};
  const openrouter =
    providers.openrouter &&
    typeof providers.openrouter === "object" &&
    !Array.isArray(providers.openrouter)
      ? (providers.openrouter as Record<string, unknown>)
      : {};
  const incoming = patch.providers.openrouter;
  return {
    ...existing,
    providers: {
      ...providers,
      openrouter: {
        ...openrouter,
        ...incoming,
        ...(openrouter.compat || incoming.compat
          ? {
              compat: {
                ...(openrouter.compat &&
                typeof openrouter.compat === "object" &&
                !Array.isArray(openrouter.compat)
                  ? (openrouter.compat as Record<string, unknown>)
                  : {}),
                ...(incoming.compat &&
                typeof incoming.compat === "object" &&
                !Array.isArray(incoming.compat)
                  ? (incoming.compat as Record<string, unknown>)
                  : {}),
              },
            }
          : {}),
        ...(openrouter.modelOverrides || incoming.modelOverrides
          ? {
              modelOverrides: {
                ...(openrouter.modelOverrides &&
                typeof openrouter.modelOverrides === "object" &&
                !Array.isArray(openrouter.modelOverrides)
                  ? (openrouter.modelOverrides as Record<string, unknown>)
                  : {}),
                ...(incoming.modelOverrides &&
                typeof incoming.modelOverrides === "object" &&
                !Array.isArray(incoming.modelOverrides)
                  ? (incoming.modelOverrides as Record<string, unknown>)
                  : {}),
              },
            }
          : {}),
      },
    },
  };
}

export async function preparePiDirectKeyAuth(
  env: Record<string, string>,
  links: Pick<typeof import("node:fs/promises"), "symlink" | "link"> = { symlink, link },
): Promise<{
  env: Record<string, string>;
  cleanup: () => Promise<void>;
}> {
  const provider = env.LYRE_DIRECT_PI_PROVIDER;
  const keyEnv = env.LYRE_DIRECT_PI_KEY_ENV;
  const routing = openRouterModelsConfig(env);
  if (!provider && !keyEnv && !routing) return { env, cleanup: async () => {} };
  const hasDirectKey = Boolean(provider || keyEnv);
  const source = hasDirectKey
    ? DIRECT_KEY_SOURCES.find(
        (entry) => entry.agent === "pi" && entry.modelProvider === provider && entry.env === keyEnv,
      )
    : undefined;
  if (hasDirectKey && (!source || !env[source.env]))
    throw new Error("Named Pi provider key is unavailable.");
  const configuredBase =
    env.PI_CODING_AGENT_DIR || process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  const base = agentDirectory(configuredBase);
  const isolated = await mkdtemp(join(tmpdir(), "amble-pi-auth-"));
  try {
    await mkdir(base, { recursive: true });
    const resources = await readdir(base, { withFileTypes: true });
    for (const resource of resources) {
      if (resource.name === "auth.json" || resource.name === "sessions") continue;
      if (routing && resource.name === "models.json") continue;
      const from = join(base, resource.name);
      const to = join(isolated, resource.name);
      await linkResource(from, to, links);
    }
    if (source) {
      const childKeyEnv = source.env;
      await writeFile(
        join(isolated, "auth.json"),
        JSON.stringify({ [provider!]: { type: "api_key", key: childKeyEnv } }),
        { mode: 0o600, flag: "wx" },
      );
    }
    if (routing) {
      const existing = await readExistingModelsConfig(join(base, "models.json"));
      await writeFile(
        join(isolated, "models.json"),
        JSON.stringify(mergeOpenRouterModelsConfig(existing, routing)),
        { mode: 0o600, flag: "wx" },
      );
    }
    return {
      env: {
        ...env,
        PI_CODING_AGENT_DIR: isolated,
        PI_CODING_AGENT_SESSION_DIR:
          env.PI_CODING_AGENT_SESSION_DIR ||
          process.env.PI_CODING_AGENT_SESSION_DIR ||
          join(base, "sessions"),
      },
      cleanup: () => rm(isolated, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(isolated, { recursive: true, force: true });
    throw error;
  }
}
