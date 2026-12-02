// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";

import { mcpRowSupportNote, mcpSupportNoteClauses, mcpSupportSummary } from "./support";

function entry(
  provider: string,
  supportsMcpServers: boolean | undefined,
  overrides: Partial<ProviderSnapshotEntry> = {},
): ProviderSnapshotEntry {
  return {
    provider,
    status: "ready",
    enabled: true,
    label: provider[0]!.toUpperCase() + provider.slice(1),
    ...(supportsMcpServers === undefined ? {} : { supportsMcpServers }),
    ...overrides,
  };
}

describe("mcpSupportSummary", () => {
  test("names the agents that can use a server when every enabled one supports it", () => {
    const summary = mcpSupportSummary([
      entry("claude", true),
      entry("codex", true),
      entry("opencode", true),
    ]);

    expect(summary.kind).toBe("all");
    expect(summary.supported).toEqual(["Claude", "Codex", "Opencode"]);
    // The page sentence names the agents, joined without an Oxford comma.
    expect(mcpSupportNoteClauses(summary)).toEqual([
      {
        key: "settings.aiAgents.tools.support.worksWith",
        values: { agents: "Claude, Codex and Opencode" },
      },
    ]);
  });

  test("names only the agents that cannot, when support is partial", () => {
    const summary = mcpSupportSummary([entry("claude", true), entry("pi", false)]);

    expect(summary.kind).toBe("partial");
    expect(summary.unsupported).toEqual(["Pi"]);
    // Two clauses, so each language can order and punctuate them.
    expect(mcpSupportNoteClauses(summary)).toEqual([
      { key: "settings.aiAgents.tools.support.worksWith", values: { agents: "Claude" } },
      { key: "settings.aiAgents.tools.support.exceptions", values: { agents: "Pi" } },
    ]);
  });

  test("reports none when no enabled agent supports servers", () => {
    const summary = mcpSupportSummary([entry("pi", false), entry("omp", false)]);

    expect(summary.kind).toBe("none");
    expect(mcpSupportNoteClauses(summary)[0]?.key).toBe("settings.aiAgents.tools.support.none");
  });

  test("a provider that has not reported the capability is unknown, never unsupported", () => {
    const summary = mcpSupportSummary([entry("claude", true), entry("newagent", undefined)]);

    expect(summary.kind).toBe("unknown");
    expect(summary.unsupported).toEqual([]);
    // No note at all: a sentence that guesses would be worse than silence.
    expect(mcpSupportNoteClauses(summary)).toEqual([]);
  });

  test("a disabled provider is excluded, because no agent can be started on it", () => {
    const summary = mcpSupportSummary([
      entry("claude", true),
      entry("pi", false, { enabled: false }),
    ]);

    expect(summary.kind).toBe("all");
    expect(summary.supported).toEqual(["Claude"]);
  });

  test("a host with no loaded agents reports unknown rather than none", () => {
    expect(mcpSupportSummary([]).kind).toBe("unknown");
    expect(mcpSupportSummary(undefined).kind).toBe("unknown");
  });

  test("falls back to the provider id when the snapshot carries no label", () => {
    const summary = mcpSupportSummary([
      { provider: "claude", status: "ready", enabled: true, supportsMcpServers: true },
    ]);

    expect(summary.supported).toEqual(["claude"]);
  });
});

describe("mcpRowSupportNote", () => {
  test("an ordinary row says nothing, because the page already covers it", () => {
    expect(mcpRowSupportNote({ alwaysLoad: false })).toBeNull();
  });

  test("an alwaysLoad row speaks for itself, since only Claude honours it", () => {
    expect(mcpRowSupportNote({ alwaysLoad: true })).toBe(
      "settings.aiAgents.tools.support.rowAlwaysLoad",
    );
  });
});

describe("support note wording", () => {
  test("one agent reads as a bare name", () => {
    expect(
      mcpSupportNoteClauses({ kind: "all", supported: ["Claude"], unsupported: [] })[0]?.values
        .agents,
    ).toBe("Claude");
  });

  test("no exception clause when every enabled agent supports tools", () => {
    const clauses = mcpSupportNoteClauses({
      kind: "all",
      supported: ["Claude", "Codex"],
      unsupported: [],
    });
    expect(clauses).toHaveLength(1);
  });
});
