// `provider auth`: the health of signed-in accounts, with an optional one-step refresh.
// Based on Hermes Agent hermes_cli/provider_auth_health.py and the `hermes auth` refresh at
// NousResearch/hermes-agent 7c55a190c (MIT, Copyright (c) 2025 Nous Research), changed for
// Amble's credential pool. It never prints a token.
import type { Command } from "commander";
import type { CommandOptions, ListResult, OutputSchema } from "../../output/index.js";
import { connectToDaemon } from "../../utils/client.js";

export interface ProviderAuthItem {
  provider: string;
  account: string;
  health: string;
  detail: string;
}

export const providerAuthSchema: OutputSchema<ProviderAuthItem> = {
  idField: "account",
  columns: [
    { header: "PROVIDER", field: "provider", width: 14 },
    { header: "ACCOUNT", field: "account", width: 24 },
    {
      header: "HEALTH",
      field: "health",
      width: 12,
      color: (value) => (value === "healthy" ? "green" : value === "stale" ? "red" : "yellow"),
    },
    { header: "DETAIL", field: "detail", width: 40 },
  ],
};

export interface ProviderAuthOptions extends CommandOptions {
  host?: string;
  refresh?: boolean;
}

export async function runAuthCommand(
  options: ProviderAuthOptions,
  _command: Command,
): Promise<ListResult<ProviderAuthItem>> {
  const client = await connectToDaemon({ target: options.daemonTarget });
  try {
    let response = await client.providerPool({ operation: "list" });
    if (response.diagnostic) throw new Error(response.diagnostic);
    const stale = response.entries.filter(
      (entry) => entry.authType === "oauth" && entry.status === "dead",
    );
    const refreshNote = new Map<string, string>();
    if (options.refresh) {
      for (const entry of stale) {
        const result = await client.providerPool({
          operation: "refresh",
          provider: entry.provider,
          id: entry.id,
        });
        refreshNote.set(entry.id, result.diagnostic ? result.diagnostic : "refreshed");
      }
      response = await client.providerPool({ operation: "list" });
    }
    return {
      type: "list",
      data: response.entries
        .filter((entry) => entry.authType === "oauth")
        .map((entry) => ({
          provider: entry.provider,
          account: entry.email ?? entry.label,
          health: entry.status === "dead" ? "stale" : "healthy",
          detail:
            refreshNote.get(entry.id) ??
            (entry.status === "dead"
              ? `Sign in again${entry.lastErrorReason ? ` (${entry.lastErrorReason})` : ""}`
              : entry.status === "exhausted"
                ? "Cooling down"
                : ""),
        })),
      schema: providerAuthSchema,
    };
  } finally {
    await client.close().catch(() => {});
  }
}
