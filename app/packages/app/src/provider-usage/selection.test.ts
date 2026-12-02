import { expect, it } from "vitest";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { selectedProviderUsage } from "./selection";
import type { ProviderUsage } from "./types";

const usage: ProviderUsage[] = [
  { providerId: "claude", displayName: "Claude", status: "error", planLabel: null, windows: [] },
  {
    providerId: "codex",
    displayName: "Codex",
    status: "unavailable",
    planLabel: null,
    windows: [],
  },
  {
    providerId: "cursor",
    displayName: "Cursor",
    status: "available",
    planLabel: null,
    windows: [],
  },
  {
    providerId: "opencode-go",
    displayName: "OpenCode Go",
    status: "available",
    planLabel: null,
    windows: [],
  },
];

it("keeps only enabled sources, including their unavailable and error reports", () => {
  expect(
    selectedProviderUsage(usage, [
      { provider: "claude", enabled: true, status: "error" },
      { provider: "codex", enabled: true, status: "unavailable" },
      { provider: "cursor", enabled: false, status: "ready" },
    ]),
  ).toEqual(usage.slice(0, 2));
  expect(selectedProviderUsage(usage, [])).toEqual([]);
});

it("uses enabled saved-account and key identities without enabling other agent sources", () => {
  const entries: ProviderSnapshotEntry[] = [
    { provider: "claude", enabled: false, status: "ready" },
    { provider: "account-1", cliAccountSource: "claude", enabled: true, status: "ready" },
    { provider: "key-1", directKeySource: "opencode-go", enabled: true, status: "ready" },
    { provider: "account-2", cliAccountSource: "codex", enabled: false, status: "ready" },
  ];
  expect(selectedProviderUsage(usage, entries)).toEqual([usage[0], usage[3]]);
  expect(
    selectedProviderUsage(usage, [{ provider: "opencode", enabled: true, status: "ready" }]),
  ).toEqual([]);
});

it("matches the usage names for xAI and Kimi coding keys", () => {
  const reports: ProviderUsage[] = ["grok", "kimi"].map((providerId) => ({
    providerId,
    displayName: providerId,
    status: "unavailable",
    planLabel: null,
    windows: [],
  }));
  expect(
    selectedProviderUsage(reports, [
      { provider: "key-1", directKeySource: "xai", enabled: true, status: "ready" },
      { provider: "key-2", directKeySource: "kimi-coding", enabled: true, status: "ready" },
    ]),
  ).toEqual(reports);
});
