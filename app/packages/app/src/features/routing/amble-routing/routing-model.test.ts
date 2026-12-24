import { describe, expect, it } from "vitest";
import {
  applyOrder,
  buildRows,
  formatCooldownEnd,
  listLevelWarnings,
  moveEntry,
  nextCooldownEnd,
  requiredConfirmations,
  routingAvailability,
  validateNewEntry,
} from "./routing-model";
import { CATALOG, makeSnapshot } from "./test-fixtures";
import type { AmbleRoutingEntry } from "./types";

const NOW = Date.parse("2026-10-27T12:00:00Z");
const entries = makeSnapshot().entries;
const connection = (id: string) => CATALOG.find((item) => item.id === id)!;

describe("ordering", () => {
  it("moves within bounds and returns the same array at the edges", () => {
    expect(moveEntry(entries, "b", -1).map((e) => e.id)).toEqual(["b", "a", "c"]);
    expect(moveEntry(entries, "a", -1)).toBe(entries);
    expect(moveEntry(entries, "c", 1)).toBe(entries);
    expect(moveEntry(entries, "missing", 1)).toBe(entries);
  });

  it("rejects an order that is not a permutation", () => {
    expect(applyOrder(entries, ["c", "b", "a"]).map((e) => e.id)).toEqual(["c", "b", "a"]);
    expect(applyOrder(entries, ["a", "b"])).toBe(entries);
    expect(applyOrder(entries, ["a", "a", "b"])).toBe(entries);
    expect(applyOrder(entries, ["a", "b", "x"])).toBe(entries);
  });
});

describe("validateNewEntry", () => {
  it("describes what is missing, then rejects the same pair twice", () => {
    expect(validateNewEntry(entries, CATALOG, null, null)).toEqual({
      ok: false,
      reason: "missing_connection",
    });
    expect(validateNewEntry(entries, CATALOG, "direct-key-work", null)).toEqual({
      ok: false,
      reason: "missing_model",
    });
    expect(validateNewEntry(entries, CATALOG, "direct-key-work", "gpt-5")).toEqual({
      ok: false,
      reason: "duplicate",
    });
    expect(validateNewEntry(entries, CATALOG, "direct-key-home", "gpt-5")).toEqual({ ok: true });
    expect(validateNewEntry(entries, CATALOG, "direct-key-work", "nope")).toEqual({
      ok: false,
      reason: "unknown",
    });
  });

  it("stops at the host limit", () => {
    const full: AmbleRoutingEntry[] = Array.from({ length: 50 }, (_, index) => ({
      id: `e${index}`,
      providerId: "direct-key-work",
      modelId: "gpt-5",
    }));
    expect(validateNewEntry(full, CATALOG, "cli-account-claude", "sonnet")).toEqual({
      ok: false,
      reason: "full",
    });
  });
});

describe("confirmations and warnings", () => {
  it("asks about a new service only when the list already has others", () => {
    expect(requiredConfirmations([], CATALOG, connection("direct-key-deepseek"))).toEqual({
      newService: false,
      secondEntryOfService: false,
    });
    expect(requiredConfirmations(entries, CATALOG, connection("direct-key-deepseek"))).toEqual({
      newService: true,
      secondEntryOfService: false,
    });
  });

  it("asks for the separate-accounts acknowledgement for a second key of one service", () => {
    expect(requiredConfirmations(entries, CATALOG, connection("direct-key-home"))).toEqual({
      newService: false,
      secondEntryOfService: true,
    });
    // Another model on the very same key is not a second account.
    expect(requiredConfirmations(entries, CATALOG, connection("direct-key-work"))).toEqual({
      newService: false,
      secondEntryOfService: false,
    });
  });

  it("asks for it on a second login of the same service as well", () => {
    expect(requiredConfirmations(entries, CATALOG, connection("cli-account-claude-2"))).toEqual({
      newService: false,
      secondEntryOfService: true,
    });
  });

  it("asks when a key joins a service that is listed through a login", () => {
    const claudeKey = {
      id: "direct-key-claude",
      label: "Claude key",
      kind: "key" as const,
      serviceId: "claude",
      serviceLabel: "Claude",
      models: [{ id: "opus", label: "Opus" }],
      modes: [],
    };
    expect(requiredConfirmations(entries, [...CATALOG, claudeKey], claudeKey)).toEqual({
      newService: false,
      secondEntryOfService: true,
    });
  });
});

describe("buildRows", () => {
  const base = { entries, catalog: CATALOG, snapshot: makeSnapshot(), nowMs: NOW };

  it("reports ready when the host knows of no limit", () => {
    const rows = buildRows({ ...base, usage: [] });
    expect(rows.map((row) => row.status.kind)).toEqual(["ready", "ready", "ready"]);
    expect(rows[0]).toMatchObject({ modelLabel: "GPT-5", connectionLabel: "Work key" });
    expect(rows[1]?.connectionKind).toBe("login");
  });

  it("flags a provider with no permission modes and reads the saved opt-in", () => {
    const modeless = { ...CATALOG[0], modeless: true as const };
    const rows = buildRows({
      ...base,
      catalog: [modeless, ...CATALOG.slice(1)],
      entries: [{ ...entries[0], acceptProviderDefaultMode: true }, ...entries.slice(1)],
      usage: [],
    });
    expect(rows[0]).toMatchObject({ offersNoModes: true, acceptsProviderDefaultMode: true });
    expect(rows[1]).toMatchObject({ offersNoModes: false, acceptsProviderDefaultMode: false });
  });

  it("reports a cooldown with its end, and drops one that already passed", () => {
    const rows = buildRows({
      ...base,
      usage: [
        {
          entryId: "a",
          providerId: "direct-key-work",
          status: "cooling_down",
          resetsAt: "2026-10-27T15:40:00Z",
        },
        {
          entryId: "b",
          providerId: "cli-account-claude",
          status: "cooling_down",
          resetsAt: "2026-10-27T11:00:00Z",
        },
        { entryId: "c", providerId: "direct-key-work", status: "cooling_down" },
      ],
    });
    expect(rows[0]?.status).toEqual({
      kind: "cooling_down",
      untilMs: Date.parse("2026-10-27T15:40:00Z"),
    });
    expect(rows[1]?.status).toEqual({ kind: "ready" });
    expect(rows[2]?.status).toEqual({ kind: "cooling_down", untilMs: null });
    expect(nextCooldownEnd(rows, NOW)).toBe(Date.parse("2026-10-27T15:40:00Z"));
  });

  it("reports an authentication problem as needing attention", () => {
    const rows = buildRows({
      ...base,
      usage: [
        {
          entryId: "a",
          providerId: "direct-key-work",
          status: "cooling_down",
          reason: "authentication",
        },
      ],
    });
    expect(rows[0]?.status).toEqual({ kind: "needs_attention", reason: "sign_in" });
  });

  it("reports a missing or off connection instead of hiding the entry", () => {
    const snapshot = makeSnapshot({
      connections: [
        { entryId: "a", available: false },
        { entryId: "b", available: true },
        { entryId: "c", available: true },
      ],
    });
    const rows = buildRows({ ...base, snapshot, usage: [] });
    expect(rows[0]?.status).toEqual({ kind: "needs_attention", reason: "connection_missing" });
    expect(rows[0]?.connectionLabel).toBeNull();
    const unknown = buildRows({
      ...base,
      snapshot: null,
      entries: [{ id: "z", providerId: "gone", modelId: "m" }],
      usage: [],
    });
    expect(unknown[0]).toMatchObject({ modelLabel: "m", status: { kind: "needs_attention" } });
  });

  it("reports the host's manual-only policy and credential class without re-deciding them", () => {
    const snapshot = makeSnapshot({
      connections: [
        { entryId: "a", available: true, credentialClass: "api-key" },
        {
          entryId: "b",
          available: true,
          credentialClass: "subscription",
          autoRotation: "manual-only",
          policyNote: "Only one Claude login is switched to automatically.",
        },
        { entryId: "c", available: true },
      ],
    });
    const rows = buildRows({ ...base, snapshot, usage: [] });
    expect(rows[0]).toMatchObject({ subscription: false, manualOnly: false, policyNote: null });
    expect(rows[1]).toMatchObject({
      subscription: true,
      manualOnly: true,
      policyNote: "Only one Claude login is switched to automatically.",
    });
    // No credential class from an older host: fall back to the saved connection's kind.
    expect(rows[2]?.subscription).toBe(false);
  });

  it("marks the host's active entry only while it can run", () => {
    const usage = [
      {
        entryId: "b",
        providerId: "cli-account-claude",
        status: "cooling_down" as const,
        resetsAt: "2026-10-27T15:40:00Z",
      },
    ];
    const active = buildRows({ ...base, usage, activeEntryId: "a" });
    expect(active.map((row) => row.status.kind)).toEqual(["active", "cooling_down", "ready"]);
    const stale = buildRows({ ...base, usage, activeEntryId: "b" });
    expect(stale[1]?.status.kind).toBe("cooling_down");
    const off = buildRows({
      ...base,
      entries: [{ ...entries[0]!, enabled: false }],
      usage: [],
      activeEntryId: "a",
    });
    expect(off[0]?.status.kind).toBe("off");
  });

  it("attaches host warnings to the entries they name, in the host's words", () => {
    const snapshot = makeSnapshot({
      warnings: [
        {
          code: "AMBLE_ROUTING_OPENROUTER_MULTIPLE",
          message: "Host wording one.",
          entryIds: ["a", "c"],
        },
        { code: "AMBLE_ROUTING_COPILOT_MULTIPLE", message: "Host wording two.", entryIds: ["c"] },
        { code: "AMBLE_ROUTING_OTHER", message: "List wide.", entryIds: [] },
      ],
    });
    const rows = buildRows({ ...base, snapshot, usage: [] });
    expect(rows[0]?.warnings).toEqual(["Host wording one."]);
    expect(rows[1]?.warnings).toEqual([]);
    expect(rows[2]?.warnings).toEqual(["Host wording one.", "Host wording two."]);
    expect(listLevelWarnings(snapshot).map((warning) => warning.code)).toEqual([
      "AMBLE_ROUTING_OTHER",
    ]);
  });

  it("never claims a live status for an off entry", () => {
    const rows = buildRows({
      ...base,
      entries: [{ ...entries[0]!, enabled: false }],
      usage: [{ entryId: "a", providerId: "direct-key-work", status: "available" }],
    });
    expect(rows[0]?.status).toEqual({ kind: "off" });
    expect(rows[0]?.enabled).toBe(false);
  });
});

describe("formatCooldownEnd", () => {
  it("shows only the time on the same day and adds the date otherwise", () => {
    const sameDay = formatCooldownEnd(NOW + 60_000, NOW, "en-US");
    const later = formatCooldownEnd(NOW + 3 * 24 * 3600_000, NOW, "en-US");
    expect(sameDay).toMatch(/\d{1,2}:\d{2}/);
    expect(sameDay).not.toMatch(/[A-Za-z]{3} \d/);
    expect(later).toMatch(/[A-Za-z]{3} \d/);
  });
});

describe("routingAvailability", () => {
  it("separates a non-owner session from a host without the feature", () => {
    expect(routingAvailability({ supported: true, providerListed: false })).toBe("available");
    expect(routingAvailability({ supported: false, providerListed: true })).toBe("denied");
    expect(routingAvailability({ supported: false, providerListed: false })).toBe("unsupported");
  });
});
