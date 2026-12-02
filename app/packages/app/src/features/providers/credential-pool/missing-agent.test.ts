import { describe, expect, it } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import {
  keepsMissingAgentRow,
  missingAgentForConnection,
  missingAgentForSignIn,
} from "./missing-agent";

function entry(
  provider: string,
  extra: Partial<ProviderSnapshotEntry> = {},
): ProviderSnapshotEntry {
  return { provider, status: "unavailable", enabled: true, ...extra } as ProviderSnapshotEntry;
}

// The owner's laptop on 2026-11-27: a Claude account added in Connections, Claude Code missing,
// Codex installed.
const laptop = [
  entry("claude", { label: "Claude", notInstalled: true }),
  entry("cli-account-pool-abc123", {
    label: "me@example.com",
    cliAccountSource: "claude",
    notInstalled: true,
  }),
  entry("codex", { status: "ready" }),
  entry("cli-account-pool-def456", { cliAccountSource: "codex", status: "ready" }),
  entry("gemini", { notInstalled: true }),
];

describe("an account whose agent program is not installed", () => {
  it("names the program the account needs", () => {
    expect(missingAgentForConnection("cli-account-pool-abc123", laptop)).toEqual({
      agent: "claude",
      name: "Claude Code",
    });
    expect(missingAgentForSignIn("anthropic", laptop)).toEqual({
      agent: "claude",
      name: "Claude Code",
    });
  });

  it("covers a saved key whose agent is missing", () => {
    const entries = [
      entry("pi", { notInstalled: true, label: "Pi" }),
      entry("direct-key-pool-k1", { directKeySource: "groq", notInstalled: true }),
    ];
    expect(missingAgentForConnection("direct-key-pool-k1", entries)).toEqual({
      agent: "pi",
      name: "Pi",
    });
  });

  it("says nothing for an installed agent or missing data from an older computer", () => {
    expect(missingAgentForConnection("cli-account-pool-def456", laptop)).toBeUndefined();
    expect(missingAgentForSignIn("openai-codex", laptop)).toBeUndefined();
    expect(missingAgentForConnection("cli-account-pool-abc123", undefined)).toBeUndefined();
    expect(missingAgentForSignIn("anthropic", undefined)).toBeUndefined();
    const older = laptop.map(({ notInstalled: _drop, ...rest }) => rest as ProviderSnapshotEntry);
    expect(missingAgentForConnection("cli-account-pool-abc123", older)).toBeUndefined();
  });

  it("keeps the account and its agent in the Providers list, and nothing else that is missing", () => {
    const kept = laptop.filter((item) => keepsMissingAgentRow(item, laptop)).map((i) => i.provider);
    expect(kept).toEqual(["claude", "cli-account-pool-abc123"]);
  });
});
