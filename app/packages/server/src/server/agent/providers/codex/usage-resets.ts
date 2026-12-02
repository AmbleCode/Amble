import { UsageResetError, type UsageResetProvider } from "../../../usage-resets/index.js";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { Logger } from "pino";
import { z } from "zod";
import { UsageResetOutcomeSchema } from "@getpaseo/protocol/usage-resets";
import {
  createProviderEnvSpec,
  type ProviderRuntimeSettings,
} from "../../provider-launch-config.js";
import { spawnProcess } from "../../../../utils/spawn.js";
import { CodexAppServerClient, CodexAppServerRpcError } from "./app-server-transport.js";
import { resolveCodexLaunchPrefix } from "./launch.js";

function unavailableReason(
  error: unknown,
): Extract<
  import("@getpaseo/protocol/usage-resets").UsageResetAvailability,
  { status: "unavailable" }
>["reason"] {
  if (error instanceof UsageResetError) return error.reason ?? "provider_unavailable";
  if (error instanceof CodexAppServerRpcError && error.code === -32601) return "unsupported";
  return "provider_unavailable";
}

interface AccountClient {
  request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown>;
  notify(method: string, params?: unknown): void;
  dispose(): Promise<void>;
}

// Shapes verified against Codex 0.156.0's generated app-server JSON schemas.
const limitsSchema = z.object({
  accountId: z.string().nullish(),
  rateLimitResetCredits: z
    .object({
      availableCount: z.number().int().nonnegative(),
      credits: z
        .array(
          z.object({
            status: z.string(),
            resetType: z.string(),
            expiresAt: z.number().int().nullish(),
          }),
        )
        .nullish(),
    })
    .nullish(),
});
const accountSchema = z.object({ account: z.object({ type: z.string() }).nullish() });
const inputSchema = z.union([
  z.object({ codexHome: z.string().min(1) }).strict(),
  z.object({ accessToken: z.string().min(1), accountId: z.string().optional() }).strict(),
  z.object({}).strict(),
]);

/** Matches the bundled usage source's credential-file search; never falls back from a token input. */
export async function resolveCodexUsageHome(input: unknown): Promise<string> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new UsageResetError("usage_reset_unavailable", "unsupported");
  if ("accessToken" in parsed.data)
    throw new UsageResetError("usage_reset_unavailable", "token_only");
  const candidates =
    "codexHome" in parsed.data
      ? [parsed.data.codexHome]
      : [
          ...(process.env.CODEX_HOME ? [process.env.CODEX_HOME] : []),
          join(homedir(), ".config", "codex"),
          join(homedir(), ".codex"),
        ];
  for (const directory of candidates) {
    if (!isAbsolute(directory)) continue;
    try {
      const auth = JSON.parse(await readFile(join(directory, "auth.json"), "utf8"));
      if (typeof auth.tokens?.access_token === "string" && auth.tokens.access_token.length > 0)
        return directory;
    } catch {
      /* The usage source checks the next credential location too. */
    }
  }
  throw new UsageResetError("usage_reset_unavailable", "account_unverified");
}

/** No threads or agents are created. Each bounded account operation owns and closes its transport. */
export function createCodexUsageResets(options: {
  logger: Logger;
  runtimeSettings: () => ProviderRuntimeSettings | undefined;
  resolveHome?: (input: unknown) => Promise<string>;
  connect?: (home: string) => Promise<AccountClient>;
  now?: () => number;
}): UsageResetProvider {
  const now = options.now ?? Date.now;
  const connect =
    options.connect ??
    (async (home: string) => {
      const settings = options.runtimeSettings();
      const launch = await resolveCodexLaunchPrefix(settings);
      const child = spawnProcess(launch.command, [...launch.args, "app-server"], {
        detached: process.platform !== "win32",
        stdio: ["pipe", "pipe", "pipe"],
        ...createProviderEnvSpec({ runtimeSettings: settings, overlays: [{ CODEX_HOME: home }] }),
      });
      if (!child.stdin || !child.stdout || !child.stderr)
        throw new Error("Codex account transport unavailable");
      return new CodexAppServerClient(
        child as import("node:child_process").ChildProcessWithoutNullStreams,
        options.logger,
      );
    });
  async function withAccount<T>(
    input: unknown,
    accountId: string,
    operation: (client: AccountClient, limits: z.infer<typeof limitsSchema>) => Promise<T>,
  ): Promise<T> {
    const home = await (options.resolveHome ?? resolveCodexUsageHome)(input);
    const client = await connect(home);
    try {
      await client.request(
        "initialize",
        { clientInfo: { name: "lyre_usage", title: "Amble Usage", version: "1" } },
        15_000,
      );
      client.notify("initialized", {});
      const account = accountSchema.parse(
        await client.request("account/read", { refreshToken: false }, 15_000),
      );
      if (account.account?.type !== "chatgpt")
        throw new UsageResetError("usage_reset_unavailable", "unsupported");
      const limits = limitsSchema.parse(
        await client.request("account/rateLimits/read", {}, 15_000),
      );
      if (!limits.accountId)
        throw new UsageResetError("usage_reset_unavailable", "account_unverified");
      if (limits.accountId !== accountId)
        throw new UsageResetError("usage_reset_unavailable", "account_changed");
      if (!limits.rateLimitResetCredits)
        throw new UsageResetError("usage_reset_unavailable", "unsupported");
      return await operation(client, limits);
    } finally {
      await client.dispose().catch(() => {
        options.logger.warn(
          { code: "usage_reset_cleanup_failed" },
          "Codex account transport cleanup failed",
        );
      });
    }
  }
  return {
    async read(input, accountId) {
      try {
        return await withAccount(input, accountId, async (_client, limits) => {
          const credits = limits.rateLimitResetCredits!;
          const expiries = (credits.credits ?? [])
            .filter(
              (credit) =>
                credit.status === "available" &&
                credit.resetType === "codexRateLimits" &&
                credit.expiresAt != null &&
                credit.expiresAt * 1000 > now(),
            )
            .map((credit) => credit.expiresAt!);
          return {
            status: "ready",
            availableCount: credits.availableCount,
            expiresAt: expiries.length
              ? new Date(Math.min(...expiries) * 1000).toISOString()
              : null,
          };
        });
      } catch (error) {
        return {
          status: "unavailable",
          reason: unavailableReason(error),
        };
      }
    },
    async consume(input, accountId, idempotencyKey, authorized) {
      let dispatched = false;
      try {
        return await withAccount(input, accountId, async (client) => {
          // Recheck after all awaited account validation, including active-session revocation.
          if (!authorized()) throw new UsageResetError("permission_denied");
          dispatched = true;
          const result = z
            .object({ outcome: UsageResetOutcomeSchema })
            .parse(
              await client.request(
                "account/rateLimitResetCredit/consume",
                { idempotencyKey },
                30_000,
              ),
            );
          return result.outcome;
        });
      } catch (error) {
        if (error instanceof UsageResetError) throw error;
        throw new UsageResetError(
          dispatched ? "usage_reset_result_unknown" : "usage_reset_unavailable",
        );
      }
    },
  };
}
