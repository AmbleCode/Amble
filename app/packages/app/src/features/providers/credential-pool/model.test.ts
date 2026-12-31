import { describe, expect, it } from "vitest";
import type { PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import {
  canRefresh,
  canReplaceSignIn,
  canReset,
  defaultLabel,
  duplicateLabel,
  formatCooldownTime,
  groupEntries,
  moveTarget,
  newEntries,
  providerTitle,
  reasonTranslationKey,
  removalMessageKey,
  sourceNote,
  statusView,
} from "./model";

function entry(overrides: Partial<PoolEntrySummary> = {}): PoolEntrySummary {
  return {
    id: "a",
    provider: "anthropic",
    label: "Work",
    authType: "api_key",
    source: "manual",
    priority: 0,
    status: "ok",
    requestCount: 0,
    borrowed: false,
    ...overrides,
  };
}

describe("providerTitle", () => {
  it("names Claude and Codex and title-cases the rest", () => {
    expect(providerTitle("anthropic")).toBe("Claude");
    expect(providerTitle("openai-codex")).toBe("Codex");
    expect(providerTitle("my-custom_provider")).toBe("My Custom Provider");
  });
});

describe("groupEntries", () => {
  it("puts Claude and Codex first, then others by title, ordered by priority", () => {
    const groups = groupEntries([
      entry({ id: "z", provider: "zeta", priority: 0 }),
      entry({ id: "c2", provider: "openai-codex", priority: 1 }),
      entry({ id: "a2", provider: "anthropic", priority: 1 }),
      entry({ id: "a1", provider: "anthropic", priority: 0 }),
      entry({ id: "b", provider: "beta", priority: 0 }),
      entry({ id: "c1", provider: "openai-codex", priority: 0 }),
    ]);
    expect(groups.map((group) => group.provider)).toEqual([
      "anthropic",
      "openai-codex",
      "beta",
      "zeta",
    ]);
    expect(groups[0]!.entries.map((item) => item.id)).toEqual(["a1", "a2"]);
  });

  it("keeps server order for equal priorities", () => {
    const groups = groupEntries([entry({ id: "x" }), entry({ id: "y" }), entry({ id: "w" })]);
    expect(groups[0]!.entries.map((item) => item.id)).toEqual(["x", "y", "w"]);
  });
});

describe("sourceNote", () => {
  it("maps borrowed and copied sources", () => {
    expect(sourceNote({ source: "env:ANTHROPIC_API_KEY" })).toBe("environment");
    expect(sourceNote({ source: "claude_code" })).toBe("claudeCode");
    expect(sourceNote({ source: "device_code" })).toBe("codexCli");
    expect(sourceNote({ source: "manual" })).toBeNull();
    expect(sourceNote({ source: "manual:oauth" })).toBeNull();
  });
});

describe("statusView", () => {
  it("derives ready, cooling and needs sign-in", () => {
    expect(statusView(entry())).toEqual({ kind: "ready", paused: false });
    expect(statusView(entry({ status: "exhausted", exhaustedUntil: 5 }))).toEqual({
      kind: "cooling",
      until: 5,
      paused: false,
    });
    expect(statusView(entry({ status: "exhausted" }))).toEqual({
      kind: "cooling",
      until: null,
      paused: false,
    });
    expect(statusView(entry({ status: "dead", lastErrorReason: "billing" }))).toEqual({
      kind: "needsSignIn",
      reason: "billing",
      paused: false,
    });
  });

  it("flags paused models on any status", () => {
    expect(statusView(entry({ benchedModels: ["opus"] })).paused).toBe(true);
    expect(statusView(entry({ benchedModels: [] })).paused).toBe(false);
  });
});

describe("row rules", () => {
  it("offers reset only when not ok or benched", () => {
    expect(canReset(entry())).toBe(false);
    expect(canReset(entry({ status: "exhausted" }))).toBe(true);
    expect(canReset(entry({ benchedModels: ["m"] }))).toBe(true);
  });

  it("offers refresh for sign-ins only", () => {
    expect(canRefresh(entry({ authType: "oauth" }))).toBe(true);
    expect(canRefresh(entry())).toBe(false);
  });

  it("maps reason codes", () => {
    expect(reasonTranslationKey("rate")).toBe("rate");
    expect(reasonTranslationKey("terminal-authentication")).toBe("signIn");
    expect(reasonTranslationKey("weird")).toBeNull();
  });

  it("resolves the duplicate label, falling back to the id", () => {
    const all = [entry({ id: "a", label: "Main" }), entry({ id: "b", duplicateOf: "a" })];
    expect(duplicateLabel(all[1]!, all)).toBe("Main");
    expect(duplicateLabel(entry({ duplicateOf: "gone" }), all)).toBe("gone");
    expect(duplicateLabel(all[0]!, all)).toBeNull();
  });
});

describe("moveTarget", () => {
  it("steps by one and stops at the ends", () => {
    expect(moveTarget(1, 3, "up")).toBe(0);
    expect(moveTarget(1, 3, "down")).toBe(2);
    expect(moveTarget(0, 3, "up")).toBeNull();
    expect(moveTarget(2, 3, "down")).toBeNull();
    expect(moveTarget(0, 1, "down")).toBeNull();
  });
});

describe("formatCooldownTime", () => {
  it("omits the date for today and adds it otherwise", () => {
    const now = new Date(2026, 10, 25, 9, 0).getTime();
    const sameDay = new Date(2026, 10, 25, 15, 5).getTime();
    const nextDay = new Date(2026, 10, 26, 15, 5).getTime();
    const today = formatCooldownTime(sameDay, now, "en-US");
    expect(today).toMatch(/3:05/);
    expect(today).not.toMatch(/Nov/);
    expect(formatCooldownTime(nextDay, now, "en-US")).toMatch(/Nov 26, .*3:05/);
  });
});

describe("newEntries and defaultLabel", () => {
  it("finds added entries", () => {
    const before = [entry({ id: "a" })];
    const after = [entry({ id: "a" }), entry({ id: "b" })];
    expect(newEntries(before, after).map((item) => item.id)).toEqual(["b"]);
  });

  it("numbers a default label by provider", () => {
    expect(defaultLabel("anthropic", [entry({ id: "a" })])).toBe("Claude 2");
    expect(defaultLabel("openai", [])).toBe("OpenAI 1");
  });
});

describe("sign in again and removal", () => {
  const copy = {
    id: "claude-work",
    provider: "claude",
    kind: "account" as const,
    enabled: true,
    cliSignIn: true,
    providerCopy: true,
  };

  it("replaces only a saved sign-in the person made", () => {
    const saved = entry({ authType: "oauth", source: "manual:oauth" });
    expect(canReplaceSignIn(saved)).toBe(true);
    expect(canReplaceSignIn({ ...saved, source: "claude_code" })).toBe(false);
    expect(canReplaceSignIn({ ...saved, connection: copy })).toBe(false);
    expect(canReplaceSignIn(entry())).toBe(false);
  });

  it("names the folder only for a copy that owns it", () => {
    expect(removalMessageKey(entry({ connection: { ...copy, ownsSignInFolder: true } }))).toBe(
      "credentialPool.remove.copyMessage",
    );
    expect(removalMessageKey(entry({ connection: copy }))).toBe("credentialPool.remove.cliMessage");
    expect(removalMessageKey(entry())).toBe("credentialPool.remove.message");
  });
});
