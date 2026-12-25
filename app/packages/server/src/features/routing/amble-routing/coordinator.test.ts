import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ChatRoutingState } from "./chat-state.js";
import { RoutingChatStore } from "./chat-store.js";
import { AmbleRoutingCoordinator } from "./coordinator.js";
import { RoutingListStore } from "./list-store.js";
import { createRoutingPolicy, type RoutingConnection } from "./policy.js";
import { RoutingUsageStore, modelScopeKey } from "./usage-store.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const connections: Record<string, RoutingConnection> = {
  "gpt-login": {
    providerId: "gpt-login",
    service: "connections:codex",
    sessionOwner: "home:codex",
    credentialClass: "subscription",
    available: true,
    displayName: "GPT login",
  },
  "gpt-key": {
    providerId: "gpt-key",
    service: "connections:codex",
    sessionOwner: "home:codex",
    credentialClass: "api-key",
    available: true,
  },
  "claude-key": {
    providerId: "claude-key",
    service: "connections:claude",
    sessionOwner: "connection:claude-key",
    credentialClass: "api-key",
    available: true,
  },
};

let home: string;
let clock: number;
beforeEach(() => {
  home = createTempDirSync("amble-routing-coordinator-", { cleanup: "manual" });
  clock = Date.UTC(2026, 9, 27, 19, 0, 0); // 2:00 PM in Chicago
});
afterEach(() => removeTempDirSync(home));

function build(
  overrides: Record<string, Partial<RoutingConnection>> = {},
  options: { random?: () => number } = {},
) {
  const lists = new RoutingListStore({ home });
  const usage = new RoutingUsageStore({ home, now: () => clock });
  const coordinator = new AmbleRoutingCoordinator({
    lists,
    chats: new RoutingChatStore({ home, now: () => clock }),
    usage,
    policy: createRoutingPolicy({
      oneSubscriptionPerVendor: true,
      requireSeparateAccountAttestation: true,
    }),
    now: () => clock,
    timeZone: "America/Chicago",
    random: options.random,
    catalog: {
      describe: (id) => (connections[id] ? { ...connections[id], ...overrides[id] } : undefined),
    },
  });
  return { lists, usage, coordinator };
}

const entries = [
  { id: "k1", providerId: "gpt-login", label: "GPT" },
  { id: "k2", providerId: "gpt-key", label: "GPT key" },
  { id: "k3", providerId: "claude-key", label: "Claude Opus" },
];
const allowClaude = { allowedServices: ["connections:claude"] };
const chatOn = (entryId: string, ...services: string[]): ChatRoutingState => ({
  currentEntryId: entryId,
  usedServices: new Set(services),
});

describe("accounts the credential pool holds (ADR-0341)", () => {
  function pool() {
    const benches = new Map<string, number>();
    return {
      benches,
      cooling: (id: string) => {
        const until = benches.get(id);
        return until !== undefined && until > clock ? { until, reason: "usage" } : null;
      },
      recordBench: (id: string, bench: { ttlMs: number | null }) => {
        benches.set(id, bench.ttlMs === null ? Number.POSITIVE_INFINITY : clock + bench.ttlMs);
        return true;
      },
    };
  }

  test("skips a connection the pool has benched and uses it again after a reset there", () => {
    const { lists, coordinator } = build();
    const accounts = pool();
    coordinator.withAccounts(accounts);
    lists.save({ entries });
    accounts.benches.set("gpt-login", Number.POSITIVE_INFINITY);
    expect(coordinator.resolveCreation()?.entry.id).toBe("k2");
    expect(coordinator.health().coolingDownEntryIds).toEqual(["k1"]);
    accounts.benches.clear();
    expect(coordinator.resolveCreation()?.entry.id).toBe("k1");
  });

  test("records its own failure on the pool, so a reset there clears it", () => {
    const { lists, coordinator } = build();
    const accounts = pool();
    coordinator.withAccounts(accounts);
    lists.save({ entries });
    coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "You have hit your usage limit." },
    });
    expect(accounts.benches.get("gpt-login")).toBeGreaterThan(clock);
    expect(coordinator.resolveCreation()?.entry.id).toBe("k2");
    accounts.benches.clear();
    expect(coordinator.resolveCreation()?.entry.id).toBe("k1");
  });

  test("keeps the reported reset for Auto Restart while the pool holds the cooldown", () => {
    const { lists, coordinator } = build();
    const accounts = pool();
    coordinator.withAccounts(accounts);
    lists.save({ entries: entries.slice(0, 2) });
    const attempted = new Set<string>();
    for (const [entryId, resetsIn] of [
      ["k1", "2h"],
      ["k2", "3h"],
    ]) {
      coordinator.planFailover({
        chat: chatOn(entryId, "connections:codex"),
        attempted,
        failure: { message: `You have hit your usage limit. Resets in ${resetsIn}` },
      });
    }
    const chat = chatOn("k2", "connections:codex");
    expect(coordinator.limitedAccounts(chat)).toEqual([
      { name: "GPT", reason: "usage", resetsAt: clock + 2 * 3_600_000 },
      { name: "GPT key", reason: "usage", resetsAt: clock + 3 * 3_600_000 },
    ]);
    // A reset on the pool entry means that account can run, so there is nothing to wait for.
    accounts.benches.delete("gpt-login");
    expect(coordinator.limitedAccounts(chat)).toBeNull();
  });

  test("keeps a monthly reset weeks ahead for Auto Restart", () => {
    const { lists, coordinator } = build();
    coordinator.withAccounts(pool());
    lists.save({ entries: entries.slice(0, 2) });
    const attempted = new Set<string>();
    for (const entryId of ["k1", "k2"]) {
      coordinator.planFailover({
        chat: chatOn(entryId, "connections:codex"),
        attempted,
        failure: { message: "Monthly usage limit reached. Resets in 25d" },
      });
    }
    const resetsAt = clock + 25 * 86_400_000;
    expect(coordinator.limitedAccounts(chatOn("k2", "connections:codex"))).toEqual([
      { name: "GPT", reason: "usage", resetsAt },
      { name: "GPT key", reason: "usage", resetsAt },
    ]);
  });
});

describe("creation", () => {
  test("a new chat starts on the first usable entry", () => {
    const { lists, coordinator } = build();
    lists.save({ entries });
    expect(coordinator.resolveCreation()?.entry.id).toBe("k1");
  });

  test("an empty or fully unavailable list cannot start a chat", () => {
    const { lists, coordinator } = build({ "gpt-login": { available: false } });
    expect(coordinator.resolveCreation()).toBeNull();
    lists.save({ entries: [entries[0]] });
    expect(coordinator.resolveCreation()).toBeNull();
  });
});

describe("starting mode", () => {
  test("a new chat carries the starting entry's saved mode and no other entry's", () => {
    const { lists, coordinator } = build();
    lists.save({
      entries: [
        { id: "k1", providerId: "gpt-login", defaultModeId: "bypass" },
        { id: "k2", providerId: "gpt-key", defaultModeId: "plan" },
      ],
    });
    expect(coordinator.resolveCreationStart()?.modeId).toBe("bypass");
  });

  test("an entry without a saved mode leaves the provider default", () => {
    const { lists, coordinator } = build();
    lists.save({ entries });
    expect(coordinator.resolveCreationStart()?.modeId).toBeUndefined();
  });
});

describe("routing modes", () => {
  test("round-robin starts successive chats on the least recently started entry", () => {
    const { lists, coordinator } = build();
    lists.save({ entries });
    expect(coordinator.resolveCreationStart("round-robin")?.enrollment.entryId).toBe("k1");
    clock += 1_000;
    expect(coordinator.resolveCreationStart("round-robin")?.enrollment.entryId).toBe("k2");
    clock += 1_000;
    expect(coordinator.resolveCreationStart("round-robin")?.enrollment.entryId).toBe("k3");
    clock += 1_000;
    expect(coordinator.resolveCreationStart("round-robin")?.enrollment.entryId).toBe("k1");
  });

  test("least-used starts on the entry with the fewest routed starts", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries });
    usage.recordSelection("gpt-key");
    usage.recordSelection("gpt-key");
    expect(coordinator.resolveCreationStart("least-used")?.enrollment.entryId).toBe("k1");
    usage.recordSelection("gpt-login");
    expect(coordinator.resolveCreationStart("least-used")?.enrollment.entryId).toBe("k3");
  });

  test("random uses the injected source among usable entries", () => {
    const { lists, coordinator } = build({}, { random: () => 0.5 });
    lists.save({ entries });
    expect(coordinator.resolveCreationStart("random")?.enrollment.entryId).toBe("k2");
  });

  test("fill-first returns to the first usable entry even when return-to-top is off", () => {
    const { lists, coordinator } = build();
    lists.save({ entries, returnToTopWhenReset: false });
    const plan = coordinator.planRequestStart({
      ...chatOn("k2", "connections:codex"),
      strategy: "fill-first",
    });
    expect(plan.kind).toBe("switch");
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("k1");
  });

  test("auto starts on the entry with the most reported capacity left", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries });
    usage.recordUsage("gpt-login", { remaining: 1, limit: 10 });
    usage.recordUsage("gpt-key", { remaining: 9, limit: 10 });
    usage.recordUsage("claude-key", { remaining: 5, limit: 10 });
    expect(coordinator.resolveCreationStart("auto")?.enrollment.entryId).toBe("k2");
  });

  test("a routed chat keeps its mode in host state and reports it for creation", () => {
    const { lists, coordinator } = build();
    lists.save({ entries });
    const start = coordinator.resolveCreationStart("round-robin");
    expect(start?.strategy).toBe("round-robin");
    expect(start?.enrollment.strategy).toBe("round-robin");
  });
});

describe("failover", () => {
  test("any provider error moves to the next entry, resuming natively within a service", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries, ...allowClaude });
    const attempted = new Set<string>();
    const plan = coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted,
      failure: { message: "429 rate limit. Try again in 30 seconds" },
    });
    expect(plan).toMatchObject({ kind: "switch", mode: "resume" });
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("k2");
    expect(attempted.has("k1")).toBe(true);
    expect(usage.coolingDownUntil("gpt-login")).toBe(clock + 30_000);
  });

  test("a rate-limited login's key sibling needs the separate-account mark, so it falls to the next service by Fork", () => {
    const { lists, coordinator } = build();
    lists.save({ entries, ...allowClaude });
    const plan = coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "429 rate limit" },
    });
    // gpt-login is a subscription, so the key sibling is not blocked by the same-key rule.
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("k2");
    const second = coordinator.planFailover({
      chat: chatOn("k2", "connections:codex"),
      attempted: new Set(["k1"]),
      failure: { message: "usage_limit_reached" },
    });
    expect(second).toMatchObject({ kind: "switch", mode: "fork" });
    expect(second.kind === "switch" && second.target.entry.id).toBe("k3");
  });

  test("the notice names both entries, the real error and the reset time", () => {
    const { lists, coordinator } = build();
    lists.save({ entries: [entries[1], entries[2]], ...allowClaude });
    const plan = coordinator.planFailover({
      chat: chatOn("k2", "connections:codex"),
      attempted: new Set(),
      failure: { message: "You've hit your session limit · resets 3:40pm (America/Chicago)" },
    });
    expect(plan.kind === "switch" && plan.notice).toBe(
      "AMBLE_ROUTING_SWITCHED: Key 1 (GPT key) failed: usage limit reached, resets 3:40 PM. Switched to Key 2 (Claude Opus). The native session, its cache, provider subagents and in-flight tool state were replaced; older history is still saved in this chat.",
    );
  });

  test("each entry is attempted once per request and the request then stops with a warning", () => {
    const { lists, coordinator } = build();
    lists.save({ entries, ...allowClaude });
    const attempted = new Set<string>();
    const outcomes: string[] = [];
    let chat = chatOn("k1", "connections:codex");
    for (let step = 0; step < 6; step += 1) {
      const plan = coordinator.planFailover({ chat, attempted, failure: { message: "500 boom" } });
      if (plan.kind !== "switch") {
        outcomes.push(plan.kind);
        if (plan.kind === "stop") expect(plan.notice).toMatch(/^AMBLE_ROUTING_EXHAUSTED:/);
        break;
      }
      outcomes.push(plan.target.entry.id);
      chat = chatOn(plan.target.entry.id, ...chat.usedServices, plan.target.connection.service);
    }
    expect(outcomes).toEqual(["k2", "k3", "stop"]);
  });

  test("entries cooling down are skipped without polling and come back at their reset time", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries, ...allowClaude });
    usage.recordFailure("gpt-key", { reason: "rate", resetsAt: clock + 60_000 });
    const skipped = coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "500 boom" },
    });
    expect(skipped.kind === "switch" && skipped.target.entry.id).toBe("k3");
    clock += 60_000;
    const back = coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "500 boom" },
    });
    expect(back.kind === "switch" && back.target.entry.id).toBe("k2");
  });

  test("a failure that blames one model benches that model only, and its success clears it", () => {
    const { lists, usage, coordinator } = build();
    const sameKey = [
      { id: "m1", providerId: "gpt-key", modelId: "model-a" },
      { id: "m2", providerId: "gpt-key", modelId: "model-b" },
      { id: "m3", providerId: "claude-key" },
    ];
    lists.save({ entries: sameKey, ...allowClaude });
    const plan = coordinator.planFailover({
      chat: chatOn("m1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "The model `model-a` does not exist or you do not have access to it" },
    });
    // The sibling model on the same key is still the next target.
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("m2");
    expect(usage.coolingDownUntil("gpt-key")).toBeNull();
    expect(usage.entryCoolingDownUntil("gpt-key", "model-a")).not.toBeNull();
    expect(usage.entryCoolingDownUntil("gpt-key", "model-b")).toBeNull();
    coordinator.recordSuccess("gpt-key", { modelId: "model-a", requestStartedAt: clock + 1 });
    expect(usage.entryCoolingDownUntil("gpt-key", "model-a")).toBeNull();
  });

  test("a rate limit stays account-wide even when the entry pins a model", () => {
    const { lists, usage, coordinator } = build();
    lists.save({
      entries: [
        { id: "m1", providerId: "gpt-key", modelId: "model-a" },
        { id: "m2", providerId: "gpt-key", modelId: "model-b" },
        { id: "m3", providerId: "claude-key" },
      ],
      ...allowClaude,
    });
    const plan = coordinator.planFailover({
      chat: chatOn("m1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "429 rate limit" },
    });
    expect(usage.entryCoolingDownUntil("gpt-key", "model-b")).not.toBeNull();
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("m3");
  });

  test("a spent Claude model-family window leaves the key's other models usable", () => {
    const { lists, usage, coordinator } = build();
    lists.save({
      entries: [
        { id: "m1", providerId: "claude-key", modelId: "claude-opus-4" },
        { id: "m2", providerId: "claude-key", modelId: "claude-sonnet-4" },
      ],
    });
    const plan = coordinator.planFailover({
      chat: chatOn("m1", "connections:claude"),
      attempted: new Set(),
      failure: { message: "You've hit your Opus limit · resets 3pm (America/Chicago)" },
    });
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("m2");
    expect(usage.entryCoolingDownUntil("claude-key", "claude-opus-4")).not.toBeNull();
    expect(usage.entryCoolingDownUntil("claude-key", "claude-sonnet-4")).toBeNull();
  });

  test("errors the host or the person caused never switch and are not recorded as limits", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries, ...allowClaude });
    for (const message of [
      "IMAGE_ATTACHMENT_REVIEW_STALE: review again",
      "REMOTE_MODEL_DENIED",
      "Permission denied by the host",
    ]) {
      expect(
        coordinator.planFailover({
          chat: chatOn("k1", "connections:codex"),
          attempted: new Set(),
          failure: { message },
        }),
      ).toEqual({ kind: "ignore" });
    }
    expect(usage.snapshot()).toEqual([]);
  });

  test("history never goes to a service the owner has not allowed", () => {
    const { lists, coordinator } = build();
    lists.save({ entries: [entries[1], entries[2]] });
    const plan = coordinator.planFailover({
      chat: chatOn("k2", "connections:codex"),
      attempted: new Set(),
      failure: { message: "500 boom" },
    });
    expect(plan.kind).toBe("stop");
    expect(plan.kind === "stop" && plan.notice).toContain("has not allowed that service");
  });
});

describe("returning to the top", () => {
  test("true (the default) returns to the first entry once its limit has reset", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries, ...allowClaude });
    usage.recordFailure("gpt-login", { reason: "usage", resetsAt: clock + 3_600_000 });
    usage.recordFailure("gpt-key", { reason: "usage", resetsAt: clock + 3_600_000 });
    const chat = chatOn("k3", "connections:codex", "connections:claude");
    expect(coordinator.planRequestStart(chat)).toEqual({ kind: "stay" });
    clock += 3_600_000;
    const plan = coordinator.planRequestStart(chat);
    expect(plan).toMatchObject({ kind: "switch", mode: "fork" });
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("k1");
    expect(plan.kind === "switch" && plan.notice).toBe(
      "AMBLE_ROUTING_RETURNED: Returned to Key 1 (GPT), which can be used again. Left Key 3 (Claude Opus).",
    );
  });

  test("false stays on the entry that last worked until it fails", () => {
    const { lists, coordinator } = build();
    lists.save({ entries, ...allowClaude, returnToTopWhenReset: false });
    expect(
      coordinator.planRequestStart(chatOn("k3", "connections:codex", "connections:claude")),
    ).toEqual({
      kind: "stay",
    });
    const failed = coordinator.planFailover({
      chat: chatOn("k3", "connections:codex", "connections:claude"),
      attempted: new Set(),
      failure: { message: "500 boom" },
    });
    // Wraps from the bottom to the top.
    expect(failed.kind === "switch" && failed.target.entry.id).toBe("k1");
  });

  test("a chat whose entry is cooling down moves on even when it would stay", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries, ...allowClaude, returnToTopWhenReset: false });
    usage.recordFailure("claude-key", { reason: "rate", resetsAt: clock + 10_000 });
    const plan = coordinator.planRequestStart(
      chatOn("k3", "connections:codex", "connections:claude"),
    );
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("k1");
  });
});

describe("snapshots", () => {
  test("list snapshot reports availability, service and manual-only entries without credentials", () => {
    const { lists, coordinator } = build({ "claude-key": { available: false } });
    lists.save({
      entries: [
        entries[0],
        { id: "k4", providerId: "gpt-login", label: "Second login" },
        entries[2],
      ],
    });
    const snapshot = coordinator.listSnapshot();
    expect(snapshot.connections).toEqual([
      expect.objectContaining({ entryId: "k1", available: true, autoRotation: "automatic" }),
      expect.objectContaining({ entryId: "k4", autoRotation: "manual-only" }),
      expect.objectContaining({ entryId: "k3", available: false }),
    ]);
    expect(JSON.stringify(snapshot)).not.toMatch(/sk-|secret|token/i);
  });

  test("usage lists cooling-down entries with ISO reset times", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries });
    usage.recordFailure("gpt-key", { reason: "rate", resetsAt: clock + 60_000, remaining: 0 });
    expect(coordinator.usageEntries()).toEqual([
      { entryId: "k1", providerId: "gpt-login", status: "available" },
      {
        entryId: "k2",
        providerId: "gpt-key",
        status: "cooling_down",
        resetsAt: new Date(clock + 60_000).toISOString(),
        reason: "rate",
        remaining: 0,
        observedAt: new Date(clock).toISOString(),
      },
      { entryId: "k3", providerId: "claude-key", status: "available" },
    ]);
  });

  test("a connection's recorded share and back-at are readable for switch targets", () => {
    const { usage, coordinator } = build();
    usage.recordUsage("gpt-login", { remaining: 25, limit: 100 });
    expect(coordinator.connectionUsageFor("gpt-login")).toEqual({
      usedPct: 75,
      backAt: null,
      runsOutAt: null,
    });
    usage.recordFailure("gpt-login", {
      reason: "usage",
      resetsAt: clock + 60_000,
      remaining: 5,
      limit: 100,
    });
    expect(coordinator.connectionUsageFor("gpt-login")).toEqual({
      usedPct: 95,
      backAt: new Date(clock + 60_000).toISOString(),
      runsOutAt: null,
    });
    expect(coordinator.connectionUsageFor("unknown")).toEqual({
      usedPct: null,
      backAt: null,
      runsOutAt: null,
    });
  });

  test("model-scoped readings keep the connection id and the model id", () => {
    const { usage, coordinator } = build();
    usage.recordFailure(modelScopeKey("gpt-login", "gpt-5"), {
      reason: "usage",
      resetsAt: clock + 60_000,
      scope: { providerId: "gpt-login", modelId: "gpt-5" },
    });
    usage.recordUsage("gpt-login", { remaining: 40, limit: 100 });
    expect(coordinator.connectionUsage()).toEqual([
      {
        providerId: "gpt-login",
        usedPct: 60,
        backAt: null,
        runsOutAt: null,
        observedAt: new Date(clock).toISOString(),
      },
      {
        providerId: "gpt-login",
        modelId: "gpt-5",
        usedPct: null,
        backAt: new Date(clock + 60_000).toISOString(),
        runsOutAt: null,
        observedAt: new Date(clock).toISOString(),
      },
    ]);
  });

  test("a live window adds the used share, a forecast, and back-at once it is full", () => {
    const { usage, coordinator } = build();
    const live = new Map([
      [
        "claude-login",
        {
          usedPct: 62.4,
          resetsAt: clock + 3_600_000,
          runsOutAt: clock + 1_800_000,
          observedAt: clock,
        },
      ],
    ]);
    coordinator.withLiveUsage({
      connections: () => [...live.keys()],
      read: (id) => live.get(id) ?? null,
    });
    expect(coordinator.connectionUsageFor("claude-login")).toEqual({
      usedPct: 62,
      backAt: null,
      runsOutAt: new Date(clock + 1_800_000).toISOString(),
    });
    live.set("claude-login", {
      usedPct: 100,
      resetsAt: clock + 3_600_000,
      runsOutAt: null,
      observedAt: clock,
    });
    expect(coordinator.connectionUsageFor("claude-login")).toEqual({
      usedPct: 100,
      backAt: new Date(clock + 3_600_000).toISOString(),
      runsOutAt: null,
    });
    // A stored share wins over the live one; a stored cooldown hides the forecast.
    usage.recordUsage("claude-login", { remaining: 10, limit: 100 });
    live.set("claude-login", {
      usedPct: 50,
      resetsAt: clock + 3_600_000,
      runsOutAt: clock + 600_000,
      observedAt: clock,
    });
    expect(coordinator.connectionUsage()).toEqual([
      {
        providerId: "claude-login",
        usedPct: 90,
        backAt: null,
        runsOutAt: new Date(clock + 600_000).toISOString(),
        observedAt: new Date(clock).toISOString(),
      },
    ]);
  });
});

describe("list warnings", () => {
  test("two OpenRouter entries come back as a warning on the snapshot and nothing else changes", () => {
    const { lists, coordinator } = build({
      "gpt-key": { vendor: "openrouter" },
      "claude-key": { vendor: "openrouter" },
    });
    lists.save({ entries });
    const snapshot = coordinator.listSnapshot();
    expect(snapshot.warnings).toEqual([
      expect.objectContaining({
        code: "AMBLE_ROUTING_OPENROUTER_MULTIPLE",
        entryIds: ["k2", "k3"],
      }),
    ]);
    expect(snapshot.connections?.every((view) => view.available)).toBe(true);
  });

  test("no warnings field when the list is clean", () => {
    const { lists, coordinator } = build();
    lists.save({ entries });
    expect(coordinator.listSnapshot()).not.toHaveProperty("warnings");
  });
});

describe("provider snapshot entry", () => {
  test("ready with one model per routing mode once an entry can run, and no entry list", () => {
    const { lists, coordinator } = build();
    lists.save({ entries });
    const entry = coordinator.providerEntry();
    expect(entry).toMatchObject({
      provider: "amble-routing",
      status: "ready",
      enabled: true,
      label: "Amble Routing",
      modes: [],
    });
    expect(entry.models.map((model) => model.id)).toEqual([
      "amble-routing:priority",
      "amble-routing:round-robin",
      "amble-routing:random",
      "amble-routing:least-used",
      "amble-routing:fill-first",
      "amble-routing:auto",
    ]);
    expect(entry.models.find((model) => model.isDefault)?.id).toBe("amble-routing:priority");
    // Nothing about the saved entries or connections leaks through the snapshot.
    expect(JSON.stringify(entry)).not.toMatch(/gpt-login|gpt-key|claude-key|GPT|Claude Opus|k1|k2/);
  });

  test("unavailable with a reason for an empty list, disabled entries, missing connections", () => {
    const { lists, coordinator } = build({ "gpt-login": { available: false } });
    expect(coordinator.providerEntry()).toMatchObject({
      status: "unavailable",
      error: "Add connections to Amble Routing in Settings first.",
      models: [],
    });
    lists.save({ entries: [{ ...entries[0], enabled: false }] });
    expect(coordinator.providerEntry().error).toBe("Every routing entry is turned off.");
    lists.save({ entries: [entries[0]] });
    expect(coordinator.providerEntry().error).toBe(
      "No routing connection is available. Check your saved keys and logins.",
    );
  });

  test("unavailable while every entry cools down, naming the earliest reset, then ready again", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries });
    usage.recordFailure("gpt-login", { reason: "usage", resetsAt: clock + 3_600_000 });
    usage.recordFailure("gpt-key", { reason: "rate", resetsAt: clock + 1_800_000 });
    usage.recordFailure("claude-key", { reason: "rate", resetsAt: clock + 7_200_000 });
    const entry = coordinator.providerEntry();
    expect(entry.status).toBe("unavailable");
    expect(entry.error).toBe(
      "Every routing connection is cooling down or needs attention. The earliest reset is 2:30 PM.",
    );
    clock += 1_800_000;
    expect(coordinator.providerEntry().status).toBe("ready");
  });
});

describe("activeEntryId", () => {
  test("is what a new request would use now and moves as entries cool down", () => {
    const { lists, usage, coordinator } = build();
    expect(coordinator.activeEntryId()).toBeNull();
    lists.save({ entries });
    expect(coordinator.activeEntryId()).toBe("k1");
    usage.recordFailure("gpt-login", { reason: "usage", resetsAt: clock + 60_000 });
    expect(coordinator.activeEntryId()).toBe("k2");
    clock += 60_000;
    expect(coordinator.activeEntryId()).toBe("k1");
  });
});

describe("separate-account rule across a detour (H3)", () => {
  // Two OpenAI accounts (login and key, different homes) around an Anthropic key.
  const apart = { "gpt-key": { sessionOwner: "connection:gpt-key" } };
  const owned = { allowedServices: ["connections:claude"] };

  test("going through another service does not unlock the second account of the limited vendor", () => {
    const { lists, usage, coordinator } = build(apart);
    lists.save({ entries, ...owned });
    const attempted = new Set<string>();
    const limited = new Set<string>();
    const first = coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted,
      limited,
      failure: { message: "429 rate limit" },
    });
    expect(first.kind === "switch" && first.target.entry.id).toBe("k3");
    usage.recordSuccess("gpt-login"); // even with the cooldown gone, this request saw the limit
    const second = coordinator.planFailover({
      chat: chatOn("k3", "connections:codex", "connections:claude"),
      attempted,
      limited,
      failure: { message: "500 boom" },
    });
    expect(second.kind).toBe("stop");
  });

  test("the attestation unlocks it", () => {
    const { lists, coordinator } = build(apart);
    lists.save({
      entries: [entries[0], { ...entries[1], separateAccount: true }, entries[2]],
      ...owned,
    });
    const attempted = new Set<string>();
    const limited = new Set<string>();
    coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted,
      limited,
      failure: { message: "429 rate limit" },
    });
    const second = coordinator.planFailover({
      chat: chatOn("k3", "connections:codex", "connections:claude"),
      attempted,
      limited,
      failure: { message: "500 boom" },
    });
    expect(second.kind === "switch" && second.target.entry.id).toBe("k2");
  });

  test("return-to-top applies the same rule while the first account is limited", () => {
    const { lists, usage, coordinator } = build(apart);
    lists.save({ entries, ...owned });
    usage.recordFailure("gpt-login", { reason: "rate", resetsAt: clock + 3_600_000 });
    const chat = chatOn("k3", "connections:codex", "connections:claude");
    expect(coordinator.planRequestStart(chat)).toEqual({ kind: "stay" });
    lists.save({
      entries: [entries[0], { ...entries[1], separateAccount: true }, entries[2]],
      ...owned,
    });
    const plan = coordinator.planRequestStart(chat);
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("k2");
  });
});

describe("failures without a reset time (M2)", () => {
  test("return-to-top does not flap back to a broken key on every message", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries: [entries[0], entries[2]], allowedServices: ["connections:claude"] });
    const failed = coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "401 unauthorized" },
    });
    expect(failed.kind === "switch" && failed.target.entry.id).toBe("k3");
    expect(usage.coolingDownUntil("gpt-login")).toBe(clock + 30 * 60_000);
    const chat = chatOn("k3", "connections:codex", "connections:claude");
    expect(coordinator.planRequestStart(chat)).toEqual({ kind: "stay" });
    clock += 29 * 60_000;
    expect(coordinator.planRequestStart(chat)).toEqual({ kind: "stay" });
    clock += 60_000;
    const back = coordinator.planRequestStart(chat);
    expect(back.kind === "switch" && back.target.entry.id).toBe("k1");
  });

  test("repeated failures wait longer each time and a success ends the streak", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries: [entries[0], entries[2]], allowedServices: ["connections:claude"] });
    const fail = () =>
      coordinator.planFailover({
        chat: chatOn("k1", "connections:codex"),
        attempted: new Set(),
        failure: { message: "500 boom" },
      });
    fail();
    expect(usage.coolingDownUntil("gpt-login")).toBe(clock + 60_000);
    clock += 60_000;
    fail();
    expect(usage.coolingDownUntil("gpt-login")).toBe(clock + 120_000);
    coordinator.recordSuccess("gpt-login");
    clock += 120_000;
    fail();
    expect(usage.coolingDownUntil("gpt-login")).toBe(clock + 60_000);
  });

  test("the notice does not present a fallback wait as a provider-reported reset", () => {
    const { lists, coordinator } = build();
    lists.save({ entries: [entries[0], entries[2]], allowedServices: ["connections:claude"] });
    const plan = coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "401 unauthorized" },
    });
    expect(plan.kind === "switch" && plan.notice).not.toContain("resets");
  });
});

describe("missing previous entry (L1)", () => {
  test("a switch from an entry that left the list still gets a complete notice", () => {
    const { lists, coordinator } = build();
    lists.save({ entries: [entries[2]] });
    const plan = coordinator.planFailover({
      chat: chatOn("removed-entry", "connections:claude"),
      attempted: new Set(),
      failure: { message: "500 boom" },
    });
    expect(plan.kind === "switch" && plan.notice).toBe(
      "AMBLE_ROUTING_SWITCHED: The previous connection failed: 500 boom. Switched to Key 1 (Claude Opus). The native session, its cache, provider subagents and in-flight tool state were replaced; older history is still saved in this chat.",
    );
  });
});

describe("storage diagnostic", () => {
  test("a damaged list loads empty and the snapshot says why", () => {
    writeFileSync(path.join(home, "amble-routing-list.json"), "{nope");
    const { coordinator } = build();
    const snapshot = coordinator.listSnapshot();
    expect(snapshot.entries).toEqual([]);
    expect(snapshot.diagnostic?.code).toBe("AMBLE_ROUTING_LIST_QUARANTINED");
    expect(coordinator.providerEntry()).toMatchObject({ status: "unavailable" });
  });
});

describe("health snapshot", () => {
  test("a blank host reports disabled, with nothing serving", () => {
    const { coordinator } = build();
    expect(coordinator.health()).toMatchObject({
      enabled: false,
      allExhausted: false,
      coolingDownEntryIds: [],
    });
  });

  test("records the serving entry, last success, and a failover with its reason", () => {
    const { lists, coordinator } = build();
    lists.save({ entries, ...allowClaude });
    expect(coordinator.health()).toMatchObject({ enabled: true, activeEntryId: "k1" });
    expect(coordinator.health().lastSuccessAt).toBeUndefined();

    coordinator.recordSuccess("gpt-login");
    expect(coordinator.health().lastSuccessAt).toBe(new Date(clock).toISOString());

    coordinator.planFailover({
      chat: chatOn("k1", "connections:codex"),
      attempted: new Set(),
      failure: { message: "You've hit your session limit · resets 3:40pm (America/Chicago)" },
    });
    expect(coordinator.health()).toMatchObject({
      activeEntryId: "k2",
      coolingDownEntryIds: ["k1"],
      lastFailoverAt: new Date(clock).toISOString(),
      lastFailoverReason: "usage",
      allExhausted: false,
    });
  });

  test("reports all-exhausted when every enabled entry is cooling down", () => {
    const { lists, usage, coordinator } = build();
    lists.save({ entries: [entries[0]] });
    usage.recordFailure("gpt-login", { reason: "usage", resetsAt: clock + 60_000 });
    expect(coordinator.health()).toMatchObject({ allExhausted: true, enabled: true });
    expect(coordinator.health().activeEntryId).toBeUndefined();
  });

  test("a quarantined list surfaces its diagnostic code only", () => {
    writeFileSync(path.join(home, "amble-routing-list.json"), "{not json");
    const { coordinator } = build();
    expect(coordinator.health().errorCode).toBe("AMBLE_ROUTING_LIST_QUARANTINED");
  });
});

test("a Bot backup list narrows failover to its ids but not the starting list", () => {
  const { lists, coordinator } = build();
  lists.save({ entries, ...allowClaude });
  const scoped: ChatRoutingState = {
    ...chatOn("k1", "connections:codex"),
    backupEntryIds: ["k3", "missing"],
  };
  const plan = coordinator.planFailover({
    chat: scoped,
    attempted: new Set(),
    failure: { message: "429 rate limit" },
  });
  expect(plan.kind === "switch" && plan.target.entry.id).toBe("k3");
  // The missing id names nothing the host saved; it adds no connection.
  expect(plan.kind === "switch" && plan.target.entry.id).not.toBe("missing");

  const start = coordinator.planRequestStart({ ...scoped, currentEntryId: null });
  expect(start.kind === "switch" && start.target.entry.id).toBe("k1");
});

test("an empty or fully stale Bot backup list keeps the host list", () => {
  const { lists, coordinator } = build();
  lists.save({ entries, ...allowClaude });
  for (const backupEntryIds of [[], ["gone"]]) {
    const plan = coordinator.planFailover({
      chat: { ...chatOn("k1", "connections:codex"), backupEntryIds },
      attempted: new Set(),
      failure: { message: "429 rate limit" },
    });
    expect(plan.kind === "switch" && plan.target.entry.id).toBe("k2");
  }
});
