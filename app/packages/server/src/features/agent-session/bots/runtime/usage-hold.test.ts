import { describe, expect, test, vi } from "vitest";
import { classifyProviderAccountFailure } from "../../../../server/agent/providers/account-switching/index.js";
import {
  BOTS_USAGE_HOLD_KIND,
  BotsUsageHold,
  usageHoldDescription,
  type BotsUsageHoldPorts,
  type PersistedBotsUsageHold,
} from "./usage-hold.js";

const MINUTE = 60_000;
const AGENT = "11111111-1111-4111-8111-111111111111";

function fixture(overrides: { resetsAt?: (provider: string) => number | null } = {}) {
  let now = Date.parse("2026-10-25T10:00:00Z");
  let target: { provider: string; model: string | null } | null = {
    provider: "claude",
    model: "sonnet",
  };
  const diagnostic = vi.fn();
  const hold = new BotsUsageHold({
    now: () => now,
    // The real shared classifier, so these cases pin the reused detection.
    classify: classifyProviderAccountFailure,
    isSongAgent: async (id) => id === AGENT,
    target: () => target,
    resetsAt: overrides.resetsAt,
    diagnostic,
  });
  return {
    hold,
    diagnostic,
    advance: (ms: number) => {
      now += ms;
    },
    setTarget: (value: typeof target) => {
      target = value;
    },
    now: () => now,
  };
}

describe("Music provider usage hold", () => {
  test.each([
    "You've hit your limit - resets 3pm",
    "usage_limit_reached",
    "insufficient_quota: you exceeded your current quota",
    "429 Too Many Requests",
    "rate limit exceeded",
  ])("holds the specialist after a classified provider failure: %s", async (message) => {
    const f = fixture();
    expect(f.hold.isHeld(AGENT)).toBe(false);
    expect(await f.hold.observeFailure(AGENT, [message])).toBe(true);
    expect(f.hold.isHeld(AGENT)).toBe(true);
    expect(f.diagnostic).toHaveBeenCalledWith("SONG_PROVIDER_USAGE_HELD");
  });

  test.each([
    "invalid api key",
    "401 unauthorized",
    "Daemon restarted before the scheduled run completed",
    "SCHEDULE_RUN_FAILED",
  ])("other failures, including authentication, never hold: %s", async (message) => {
    const f = fixture();
    expect(await f.hold.observeFailure(AGENT, [message])).toBe(false);
    expect(f.hold.isHeld(AGENT)).toBe(false);
    expect(f.hold.notice(AGENT)).toBeNull();
    expect(f.diagnostic).not.toHaveBeenCalled();
  });

  test("the provider's own message is found among the candidates and never copied into the notice", async () => {
    const f = fixture();
    expect(
      await f.hold.observeFailure(AGENT, [undefined, "SCHEDULE_RUN_FAILED", "usage_limit_reached"]),
    ).toBe(true);
    const notice = f.hold.notice(AGENT)!;
    expect(notice).toContain("claude");
    expect(notice).toContain("usage limit");
    expect(notice).not.toContain("usage_limit_reached");
  });

  test("ordinary Amble agents are never held", async () => {
    const f = fixture();
    expect(await f.hold.observeFailure("ordinary-agent", ["usage_limit_reached"])).toBe(false);
    expect(f.hold.isHeld("ordinary-agent")).toBe(false);
  });

  test("an unknown reset uses a bounded, doubling backoff that expires on its own", async () => {
    const f = fixture();
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.advance(14 * MINUTE);
    expect(f.hold.isHeld(AGENT)).toBe(true);
    f.advance(2 * MINUTE);
    expect(f.hold.isHeld(AGENT)).toBe(false);
    // A second consecutive failure waits longer; repeated failures stay capped.
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.advance(29 * MINUTE);
    expect(f.hold.isHeld(AGENT)).toBe(true);
    f.advance(2 * MINUTE);
    expect(f.hold.isHeld(AGENT)).toBe(false);
    for (let i = 0; i < 12; i++) {
      await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
      f.advance(2 * 60 * MINUTE + 1);
      expect(f.hold.isHeld(AGENT)).toBe(false);
    }
  });

  test("a provider-reported reset is honoured, with a ceiling", async () => {
    let reset: number | null = null;
    const f = fixture({ resetsAt: () => reset });
    reset = f.now() + 90 * MINUTE;
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.advance(89 * MINUTE);
    expect(f.hold.isHeld(AGENT)).toBe(true);
    expect(f.hold.notice(AGENT)).toContain("2026-10-25T11:30:00.000Z");
    f.advance(2 * MINUTE);
    expect(f.hold.isHeld(AGENT)).toBe(false);
    reset = f.now() + 365 * 24 * 60 * MINUTE;
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.advance(7 * 24 * 60 * MINUTE + 1);
    expect(f.hold.isHeld(AGENT)).toBe(false);
    // A reset in the past is not evidence of anything; fall back to the backoff.
    reset = f.now() - MINUTE;
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    expect(f.hold.isHeld(AGENT)).toBe(true);
  });

  test("the notice names the provider, the limit, the resume time and the reviewed switch", async () => {
    const f = fixture();
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    const usage = f.hold.notice(AGENT)!;
    expect(usage).toContain("claude");
    expect(usage).toContain("usage limit");
    expect(usage).toContain("2026-10-25T10:15:00.000Z");
    expect(usage).toMatch(/did not report a reset/i);
    expect(usage).toMatch(/switch .*provider or model/i);
    expect(usage).toMatch(/never switch/i);
    f.hold.release(AGENT);
    await f.hold.observeFailure(AGENT, ["429 too many requests"]);
    expect(f.hold.notice(AGENT)).toContain("rate limit");
  });

  test("switching the provider or model, a success or a manual run releases the hold", async () => {
    const f = fixture();
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.setTarget({ provider: "claude", model: "opus" });
    expect(f.hold.isHeld(AGENT)).toBe(false);
    expect(f.hold.notice(AGENT)).toBeNull();
    f.setTarget({ provider: "claude", model: "sonnet" });
    expect(f.hold.isHeld(AGENT)).toBe(false);

    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.hold.succeeded(AGENT);
    expect(f.hold.isHeld(AGENT)).toBe(false);
    // Success also resets the backoff ladder.
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.advance(16 * MINUTE);
    expect(f.hold.isHeld(AGENT)).toBe(false);

    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.hold.release(AGENT);
    expect(f.hold.isHeld(AGENT)).toBe(false);
  });

  test("a vanished agent is not held and retained entries stay bounded", async () => {
    const f = fixture();
    await f.hold.observeFailure(AGENT, ["usage_limit_reached"]);
    f.setTarget(null);
    expect(f.hold.isHeld(AGENT)).toBe(false);

    const many = new BotsUsageHold({
      now: () => 0,
      classify: classifyProviderAccountFailure,
      isSongAgent: async () => true,
      target: () => ({ provider: "claude", model: null }),
    });
    for (let i = 0; i < 400; i++) await many.observeFailure(`agent-${i}`, ["usage_limit_reached"]);
    expect(many.size).toBeLessThanOrEqual(256);
    expect(many.isHeld("agent-399")).toBe(true);
    expect(many.isHeld("agent-0")).toBe(false);
  });
});

describe("reset-aware and persisted usage hold", () => {
  function persisted() {
    let saved: PersistedBotsUsageHold[] = [];
    return {
      store: {
        load: () => saved.map((hold) => ({ ...hold })),
        save: (holds: PersistedBotsUsageHold[]) => {
          saved = holds.map((hold) => ({ ...hold }));
        },
      },
      saved: () => saved,
    };
  }

  function host(
    store: ReturnType<typeof persisted>["store"],
    options: {
      now?: number;
      target?: () => { provider: string; model: string | null } | null;
      resetsAt?: BotsUsageHoldPorts["resetsAt"];
      publish?: BotsUsageHoldPorts["publish"];
    } = {},
  ) {
    return new BotsUsageHold({
      now: () => options.now ?? Date.parse("2026-10-25T10:00:00Z"),
      classify: classifyProviderAccountFailure,
      isSongAgent: async (id) => id === AGENT,
      target: options.target ?? (() => ({ provider: "claude", model: "sonnet" })),
      resetsAt: options.resetsAt,
      publish: options.publish,
      store,
    });
  }

  test("the reset the host learned is awaited and asked with the agent and the failure", async () => {
    const resetsAt = vi.fn(async () => Date.parse("2026-10-25T11:40:00Z"));
    const hold = host(persisted().store, { resetsAt });
    await hold.observeFailure(AGENT, [undefined, "You've hit your usage limit."]);
    expect(resetsAt).toHaveBeenCalledWith("claude", Date.parse("2026-10-25T10:00:00Z"), {
      agentId: AGENT,
      messages: ["You've hit your usage limit."],
    });
    expect(hold.notice(AGENT)).toContain("2026-10-25T11:40:00.000Z");
    expect(hold.notice(AGENT)).not.toMatch(/did not report/);
  });

  test("a failing reset lookup falls back to the bounded backoff", async () => {
    const hold = host(persisted().store, {
      resetsAt: async () => {
        throw new Error("offline");
      },
    });
    expect(await hold.observeFailure(AGENT, ["usage_limit_reached"])).toBe(true);
    expect(hold.notice(AGENT)).toContain("2026-10-25T10:15:00.000Z");
  });

  test("a hold survives a restart, even before the Bot is loaded again", async () => {
    const disk = persisted();
    await host(disk.store, {
      resetsAt: () => Date.parse("2026-10-25T11:40:00Z"),
    }).observeFailure(AGENT, ["usage_limit_reached"]);
    expect(disk.saved()).toEqual([
      expect.objectContaining({ agentId: AGENT, provider: "claude", model: "sonnet" }),
    ]);
    // No provider text or credential is kept.
    expect(JSON.stringify(disk.saved())).not.toContain("usage_limit_reached");

    let loaded = false;
    const restarted = host(disk.store, {
      now: Date.parse("2026-10-25T11:00:00Z"),
      target: () => (loaded ? { provider: "claude", model: "sonnet" } : null),
    });
    expect(restarted.isHeld(AGENT)).toBe(true);
    loaded = true;
    expect(restarted.isHeld(AGENT)).toBe(true);
    expect(host(disk.store, { now: Date.parse("2026-10-25T11:41:00Z") }).isHeld(AGENT)).toBe(false);
  });

  test("a target change after a restart clears the saved hold", async () => {
    const disk = persisted();
    await host(disk.store).observeFailure(AGENT, ["usage_limit_reached"]);
    const restarted = host(disk.store, { target: () => ({ provider: "codex", model: null }) });
    expect(restarted.isHeld(AGENT)).toBe(false);
    expect(disk.saved()).toEqual([]);
  });

  test("success and release are saved too", async () => {
    const disk = persisted();
    const hold = host(disk.store);
    await hold.observeFailure(AGENT, ["usage_limit_reached"]);
    hold.succeeded(AGENT);
    expect(disk.saved()).toEqual([]);
    await hold.observeFailure(AGENT, ["usage_limit_reached"]);
    hold.release(AGENT);
    expect(disk.saved()).toEqual([]);
  });

  test("a store that cannot save never breaks the wake", async () => {
    const hold = host({
      load: () => [],
      save: () => {
        throw new Error("disk full");
      },
    });
    expect(await hold.observeFailure(AGENT, ["usage_limit_reached"])).toBe(true);
    expect(hold.isHeld(AGENT)).toBe(true);
  });

  test("the hold is shown while it lasts and removed when it ends", async () => {
    const publish = vi.fn();
    const disk = persisted();
    const hold = host(disk.store, {
      publish,
      resetsAt: () => Date.parse("2026-10-25T11:40:00Z"),
    });
    await hold.observeFailure(AGENT, ["usage_limit_reached"]);
    expect(publish).toHaveBeenLastCalledWith(AGENT, {
      kind: "usage",
      resumesAt: Date.parse("2026-10-25T11:40:00Z"),
      resetKnown: true,
    });
    hold.succeeded(AGENT);
    expect(publish).toHaveBeenLastCalledWith(AGENT, null);

    // A restored hold is shown again at start.
    const shown = vi.fn();
    await hold.observeFailure(AGENT, ["usage_limit_reached"]);
    host(disk.store, { publish: shown });
    expect(shown).toHaveBeenCalledWith(AGENT, expect.objectContaining({ kind: "usage" }));
  });
});

describe("usage hold description", () => {
  const now = Date.parse("2026-10-25T10:00:00Z");
  test("says until when and which limit, with about for a bounded wait", () => {
    const at = Date.parse("2026-10-25T15:40:00Z");
    expect(
      usageHoldDescription({ kind: "usage", resumesAt: at, resetKnown: true }, now, "UTC"),
    ).toBe("Paused until 3:40 PM (usage limit)");
    expect(
      usageHoldDescription({ kind: "rate", resumesAt: at, resetKnown: false }, now, "UTC"),
    ).toBe("Paused until about 3:40 PM (rate limit)");
    expect(BOTS_USAGE_HOLD_KIND).toBe("usage-hold");
  });
});
