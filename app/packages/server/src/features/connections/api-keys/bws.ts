// Bitwarden Secrets Manager (`bws`). The access token travels in the child's environment, never
// in its arguments, and command output is never put in an error message.
import { z } from "zod";
import type { Exec } from "../../browser-access/password-managers/index.js";

const TIMEOUT_MS = 20_000;
const ListSchema = z.array(z.object({ id: z.string().uuid(), key: z.string() }));
const SecretSchema = z.object({ id: z.string().uuid(), value: z.string().min(1).max(16384) });

export interface BwsConnection {
  token: string;
  serverUrl?: string;
}

export interface SecretsManager {
  list(connection: BwsConnection): Promise<Array<{ id: string; name: string }>>;
  read(connection: BwsConnection, secretId: string): Promise<string>;
}

export const BWS_UNAVAILABLE =
  "Bitwarden Secrets Manager could not be read. Check that `bws` is installed on this computer and the access token is still valid.";

export function createSecretsManager(exec: Exec): SecretsManager {
  async function run(connection: BwsConnection, args: string[]): Promise<unknown> {
    try {
      const result = await exec("bws", [...args, "--output", "json", "--color", "no"], {
        env: {
          BWS_ACCESS_TOKEN: connection.token,
          ...(connection.serverUrl ? { BWS_SERVER_URL: connection.serverUrl } : {}),
        },
        timeoutMs: TIMEOUT_MS,
      });
      if (result.exitCode !== 0) throw new Error("exit");
      return JSON.parse(result.stdout);
    } catch {
      throw new Error(BWS_UNAVAILABLE);
    }
  }

  function parse<T>(schema: z.ZodType<T>, value: unknown): T {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new Error(BWS_UNAVAILABLE);
    return parsed.data;
  }

  return {
    async list(connection) {
      const rows = parse(ListSchema, await run(connection, ["secret", "list"]));
      // `secret list` also returns values; only ids and names leave this function.
      return rows.map((row) => ({ id: row.id, name: row.key.slice(0, 256) }));
    },
    async read(connection, secretId) {
      const secret = parse(SecretSchema, await run(connection, ["secret", "get", secretId]));
      if (secret.id !== secretId) throw new Error(BWS_UNAVAILABLE);
      return secret.value;
    },
  };
}
