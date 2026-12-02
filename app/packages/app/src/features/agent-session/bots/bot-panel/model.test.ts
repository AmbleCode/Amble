import { describe, expect, it } from "vitest";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import {
  activeEntry,
  backupsSummaryCount,
  backupsView,
  canMoveEntry,
  describeTime,
  formatCount,
  initialDisclosure,
  initialLetter,
  moveEntry,
  pickAction,
  pickerProvidersForBot,
  targetForPick,
  selectorView,
  newestFirst,
  switchView,
  modelSubtitle,
  type BotBackupEntry,
  type BotPanelBackups,
  type BotPanelProvider,
} from "./model";

const entries: BotBackupEntry[] = [
  { id: "a", label: "Primary", providerLabel: "Claude", enabled: true, state: "failed" },
  { id: "b", label: "Second", providerLabel: "Codex", enabled: true, state: "active" },
  { id: "c", label: "Third", providerLabel: "Gemini", enabled: false, state: "standby" },
];

function backups(overrides: Partial<BotPanelBackups>): BotPanelBackups {
  return { mode: "routing", entries, ...overrides };
}

describe("ordering", () => {
  it("moves an entry one step and leaves the input untouched", () => {
    const next = moveEntry(entries, "b", "up");
    expect(next.map((entry) => entry.id)).toEqual(["b", "a", "c"]);
    expect(entries.map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });

  it("does not move past either end or for an unknown id", () => {
    expect(canMoveEntry(entries, "a", "up")).toBe(false);
    expect(canMoveEntry(entries, "c", "down")).toBe(false);
    expect(canMoveEntry(entries, "missing", "up")).toBe(false);
    expect(moveEntry(entries, "a", "up").map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });

  it("finds the active entry, if any", () => {
    expect(activeEntry(entries)?.id).toBe("b");
    expect(
      activeEntry(entries.map((entry) => Object.assign({}, entry, { state: "standby" as const }))),
    ).toBe(undefined);
  });
});

describe("backupsView", () => {
  it("makes the list editable only while Routing is on", () => {
    expect(backupsView(backups({}), true).listEditable).toBe(true);
    expect(backupsView(backups({ mode: "automatic" }), true).listEditable).toBe(false);
    expect(backupsView(backups({ mode: "off" }), true).listEditable).toBe(false);
  });

  it("hides the list when backups are unavailable or empty", () => {
    expect(backupsView(backups({ mode: "unavailable" }), true).showList).toBe(false);
    expect(backupsView(backups({ entries: [] }), true).showList).toBe(false);
    expect(backupsView(backups({ mode: "off" }), true).showList).toBe(true);
  });

  it("offers one mode action only when the caller allows Routing and can act", () => {
    expect(backupsView(backups({ mode: "off", canEnableRouting: true }), true).action).toBe(
      "enable",
    );
    expect(backupsView(backups({ mode: "automatic", canEnableRouting: true }), true).action).toBe(
      "replace",
    );
    expect(backupsView(backups({ mode: "off", canEnableRouting: true }), false).action).toBe(null);
    expect(backupsView(backups({ mode: "off" }), true).action).toBe(null);
    expect(backupsView(backups({ mode: "routing", canEnableRouting: true }), true).action).toBe(
      null,
    );
    expect(backupsView(backups({ mode: "unavailable", canEnableRouting: true }), true).action).toBe(
      null,
    );
  });

  it("never shows a failover that has no record, even when an entry is marked failed", () => {
    expect(backupsView(backups({}), true).showFailover).toBe(false);
    const record = { from: "Primary", to: "Second", at: 1 };
    expect(backupsView(backups({ failoverHappened: record }), true).showFailover).toBe(true);
    expect(
      backupsView(backups({ mode: "automatic", failoverHappened: record }), true).showFailover,
    ).toBe(false);
  });
});

describe("switchView", () => {
  it("disables the control while pending or unsupported", () => {
    expect(switchView("idle")).toMatchObject({ disabled: false, pending: false });
    expect(switchView("pending")).toMatchObject({ disabled: true, pending: true });
    expect(switchView("unsupported")).toMatchObject({ disabled: true, unsupported: true });
  });

  it("shows an error only when there is a message to show", () => {
    expect(switchView("error", "Host refused").showError).toBe(true);
    expect(switchView("error", "  ").showError).toBe(false);
    expect(switchView("error").showError).toBe(false);
    expect(switchView("error", "Host refused").disabled).toBe(false);
  });
});

describe("describeTime", () => {
  const now = 1_800_000_000_000;
  it("buckets by age", () => {
    expect(describeTime(now - 5_000, now)).toEqual({ kind: "now" });
    expect(describeTime(now - 5 * 60_000, now)).toEqual({ kind: "minutes", count: 5 });
    expect(describeTime(now - 3 * 3_600_000, now)).toEqual({ kind: "hours", count: 3 });
    expect(describeTime(now - 2 * 86_400_000, now)).toEqual({ kind: "days", count: 2 });
    expect(describeTime(now - 30 * 86_400_000, now)).toEqual({
      kind: "date",
      at: now - 30 * 86_400_000,
    });
  });

  it("treats a future timestamp as now", () => {
    expect(describeTime(now + 60_000, now)).toEqual({ kind: "now" });
  });
});

describe("small formatters", () => {
  it("formats counts", () => {
    expect(formatCount(null)).toBe("-");
    expect(formatCount(0)).toBe("0");
    expect(formatCount(7)).toBe("7");
    expect(formatCount(250)).toBe("99+");
    expect(formatCount(-1)).toBe("-");
    expect(formatCount(Number.NaN)).toBe("-");
  });

  it("sorts earlier chats newest first with a stable tie-break", () => {
    const sorted = newestFirst([
      { id: "b", title: "B", updatedAt: 5 },
      { id: "a", title: "A", updatedAt: 5 },
      { id: "c", title: "C", updatedAt: 9 },
    ]);
    expect(sorted.map((chat) => chat.id)).toEqual(["c", "a", "b"]);
  });

  it("takes the first letter, including non-ASCII, with a fallback", () => {
    expect(initialLetter("  researcher")).toBe("R");
    expect(initialLetter("éclaire")).toBe("É");
    expect(initialLetter("   ")).toBe("?");
  });

  it("keeps the documented default open sections and applies overrides", () => {
    const defaults = initialDisclosure();
    expect(defaults.model).toBe(true);
    expect(defaults.backups).toBe(true);
    expect(defaults.chat).toBe(false);
    expect(initialDisclosure({ chat: true }).chat).toBe(true);
    expect(defaults.chat).toBe(false);
  });
});

const model = (id: string, label = id) => ({ id, label });
const key = (id: string, label: string, models = [model("m1"), model("m2")]) => ({
  id,
  label,
  kind: "api-key" as const,
  available: true,
  models,
});
const claude: BotPanelProvider = {
  id: "claude",
  label: "Claude Code",
  available: true,
  keys: [key("claude-1", "Primary key"), key("claude-2", "Backup key")],
};
const codex: BotPanelProvider = {
  id: "codex",
  label: "Codex",
  available: true,
  keys: [key("codex-1", "Signed in as Jon")],
};
const providers = [claude, codex];
const current = { providerId: "claude", keyId: "claude-1", modelId: "m1" };

describe("model selector", () => {
  it("keeps the card usable on an unsupported host only when onSelectModel exists", () => {
    expect(selectorView("unsupported", undefined, true)).toMatchObject({
      disabled: false,
      currentKeyOnly: true,
      unsupported: true,
    });
    expect(selectorView("unsupported", undefined, false).disabled).toBe(true);
  });

  it("disables everything while pending and keeps an error retryable", () => {
    expect(selectorView("pending", undefined, true)).toMatchObject({
      disabled: true,
      pending: true,
    });
    expect(selectorView("error", "Refused", true)).toMatchObject({
      disabled: false,
      currentKeyOnly: false,
      showError: true,
    });
    expect(selectorView("idle", undefined, false).disabled).toBe(false);
  });

  it("calls onSelectModel for every pick and does nothing for the current model", () => {
    const same = { providerId: "claude", keyId: "claude-1", modelId: "m1" };
    expect(pickAction(current, same, true, true)).toBe("none");
    expect(pickAction(current, same, false, false)).toBe("none");
    expect(
      pickAction(current, { providerId: "claude", keyId: "claude-1", modelId: "m2" }, true, false),
    ).toBe("select");
    expect(
      pickAction(current, { providerId: "claude", keyId: "claude-2", modelId: "m1" }, true, false),
    ).toBe("select");
    expect(
      pickAction(current, { providerId: "codex", keyId: "codex-1", modelId: "m1" }, true, true),
    ).toBe("select");
  });

  it("uses the deprecated continue alias only for another provider without onSelectModel", () => {
    const other = { providerId: "codex", keyId: "codex-1", modelId: "m1" };
    expect(pickAction(current, other, false, true)).toBe("continue");
    expect(
      pickAction(current, { providerId: "claude", keyId: "claude-2", modelId: "m1" }, false, true),
    ).toBe("none");
    expect(pickAction(current, other, false, false)).toBe("none");
  });

  it("subtitles the card with provider and key", () => {
    expect(modelSubtitle({ providerLabel: "Claude Code", keyLabel: "Primary key" })).toBe(
      "Claude Code \u00b7 Primary key",
    );
    expect(modelSubtitle({ providerLabel: "Claude Code" })).toBe("Claude Code");
    expect(modelSubtitle({ providerLabel: "Claude Code", keyLabel: "  " })).toBe("Claude Code");
  });

  it("counts entries for the collapsed Backups summary only while a list is live", () => {
    expect(backupsSummaryCount({ mode: "routing", entries })).toBe(3);
    expect(backupsSummaryCount({ mode: "automatic", entries })).toBe(3);
    expect(backupsSummaryCount({ mode: "off", entries })).toBe(null);
    expect(backupsSummaryCount({ mode: "routing", entries: [] })).toBe(null);
  });
});

describe("the composer's picker in the Bot panel", () => {
  const row = (provider: string, modelId: string) => ({
    favoriteKey: `${provider}:${modelId}`,
    provider,
    providerLabel: provider,
    modelId,
    modelLabel: modelId,
  });
  const listed = (id: string): ProviderSelectorProvider => ({
    id,
    label: id,
    modelSelection: { kind: "models", rows: [row(id, "m1")] },
  });
  const options = {
    currentKeyId: "claude-1",
    currentKeyOnly: false,
    routingReason: "Routing is a Backups setting",
    unsupportedReason: "Needs a computer update",
  };

  it("keeps every composer provider and model when the host can continue elsewhere", () => {
    const list = [listed("claude-1"), listed("codex-1"), listed("gemini-1")];
    expect(pickerProvidersForBot(list, options)).toEqual(list);
  });

  it("shows Amble Routing as unavailable with its reason instead of hiding it", () => {
    const routing = listed("amble-routing");
    const result = pickerProvidersForBot([listed("claude-1"), routing], options);
    expect(result.map((entry) => entry.id)).toEqual(["claude-1", "amble-routing"]);
    expect(result[1].modelSelection).toEqual({
      kind: "error",
      message: "Routing is a Backups setting",
    });
  });

  it("limits an unsupported host to the current connection, with the reason on the rest", () => {
    const result = pickerProvidersForBot([listed("claude-1"), listed("codex-1")], {
      ...options,
      currentKeyOnly: true,
    });
    expect(result[0].modelSelection.kind).toBe("models");
    expect(result[1].modelSelection).toEqual({ kind: "error", message: "Needs a computer update" });
  });

  it("keeps a grouped provider that holds the current connection", () => {
    const grouped: ProviderSelectorProvider = {
      id: "local",
      label: "Local",
      modelSelection: { kind: "models", rows: [row("claude-1", "m1"), row("other", "m2")] },
    };
    expect(pickerProvidersForBot([grouped], { ...options, currentKeyOnly: true })).toEqual([
      grouped,
    ]);
  });

  it("maps a pick back to its provider and connection, and ignores an unknown one", () => {
    expect(targetForPick(providers, "claude-2", "m1")).toEqual({
      providerId: "claude",
      keyId: "claude-2",
      modelId: "m1",
    });
    expect(targetForPick(providers, "codex-1", "m2")).toEqual({
      providerId: "codex",
      keyId: "codex-1",
      modelId: "m2",
    });
    expect(targetForPick(providers, "amble-routing", "m1")).toBe(null);
  });
});
