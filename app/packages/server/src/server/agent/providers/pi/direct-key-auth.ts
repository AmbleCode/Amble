import { mkdtemp, readdir, mkdir, rm, symlink, link, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DIRECT_KEY_SOURCES } from "@getpaseo/protocol/direct-key-sources";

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
export async function preparePiDirectKeyAuth(
  env: Record<string, string>,
  links: Pick<typeof import("node:fs/promises"), "symlink" | "link"> = { symlink, link },
): Promise<{
  env: Record<string, string>;
  cleanup: () => Promise<void>;
}> {
  const provider = env.LYRE_DIRECT_PI_PROVIDER;
  const keyEnv = env.LYRE_DIRECT_PI_KEY_ENV;
  if (!provider && !keyEnv) return { env, cleanup: async () => {} };
  const source = DIRECT_KEY_SOURCES.find(
    (entry) => entry.agent === "pi" && entry.modelProvider === provider && entry.env === keyEnv,
  );
  if (!source || !env[source.env]) throw new Error("Named Pi provider key is unavailable.");
  const configuredBase =
    env.PI_CODING_AGENT_DIR || process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  const base = agentDirectory(configuredBase);
  const isolated = await mkdtemp(join(tmpdir(), "amble-pi-auth-"));
  try {
    await mkdir(base, { recursive: true });
    const resources = await readdir(base, { withFileTypes: true });
    for (const resource of resources) {
      if (resource.name === "auth.json" || resource.name === "sessions") continue;
      const from = join(base, resource.name);
      const to = join(isolated, resource.name);
      await linkResource(from, to, links);
    }
    await writeFile(
      join(isolated, "auth.json"),
      JSON.stringify({ [provider]: { type: "api_key", key: keyEnv } }),
      { mode: 0o600, flag: "wx" },
    );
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
