import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComputerPolicy } from "../computer-policy/evaluator.js";
import {
  createBotsAutoReviewShadow,
  type BotsAutoReviewShadow,
} from "../autoreview-shadow/service.js";
import { createBotsAutoReviewAct, type BotsAutoReviewAct } from "./service.js";
import {
  ACT_MAX_UNATTENDED_STREAK,
  ACT_SIGNOFF_ACK,
  ACT_SIGNOFF_FILE,
  type ActDecisionInput,
} from "./contracts.js";
import { createTempDir, removeTempDir } from "../../../../test-utils/temp-dir.js";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const T0 = 1_800_000_000_000;
const BOT = "bot-1";
const digest = (n: number) => n.toString(16).padStart(64, "a");

const allowDocs: ComputerPolicy["rules"] = [
  { effect: "deny", kinds: ["navigate"], pattern: "*.evil.com" },
  { effect: "allow", kinds: ["navigate", "interact"], pattern: "docs.good.com" },
];
const preview = (rules = allowDocs, extra: Partial<ComputerPolicy> = {}): ComputerPolicy => ({
  revision: 4,
  rules,
  preview: true,
  ...extra,
});
const input = (over: Partial<ActDecisionInput> = {}): ActDecisionInput => ({
  botId: BOT,
  actor: "agent",
  kind: "navigate",
  url: "https://docs.good.com/a",
  residentUrl: null,
  policy: preview(),
  digest: digest(1),
  ...over,
});

const dirs: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(dirs.splice(0).map((dir) => removeTempDir(dir)));
});

interface World {
  dir: string;
  clock: { now: number };
  shadow: BotsAutoReviewShadow;
  act: BotsAutoReviewAct;
  observe(count: number, policy?: ComputerPolicy): Promise<void>;
  sign(): Promise<void>;
  records(): Promise<Array<Record<string, unknown>>>;
}

/** A real shadow log in a temp folder, filled the way the real observer fills it. */
async function world(
  options: { startAgo?: number; observed?: number; signed?: boolean; enable?: boolean } = {},
): Promise<World> {
  const dir = await createTempDir("act-", { cleanup: "manual" });
  dirs.push(dir);
  const clock = { now: T0 };
  const shadow = createBotsAutoReviewShadow({
    enabled: true,
    directory: dir,
    now: () => clock.now,
  });
  const act = createBotsAutoReviewAct({ directory: dir, log: shadow.log, now: () => clock.now });
  const w: World = {
    dir,
    clock,
    shadow,
    act,
    async observe(count, policy = preview()) {
      for (let n = 0; n < count; n += 1)
        shadow.observer!.observeComputerAction({
          botId: BOT,
          actor: "agent",
          kind: "navigate",
          url: "https://docs.good.com/a",
          residentUrl: null,
          policy,
        });
      await shadow.flush();
    },
    async sign() {
      await writeFile(
        path.join(dir, ACT_SIGNOFF_FILE),
        JSON.stringify({
          version: 1,
          scope: "autoreview-act",
          signedOffBy: "Test Owner",
          signedOffAt: "2026-11-23",
          acknowledgement: ACT_SIGNOFF_ACK,
        }),
      );
    },
    async records() {
      const text = await readFile(path.join(dir, "shadow.log"), "utf8");
      return text
        .trim()
        .split("\n")
        .map((line) => (JSON.parse(line) as { record: Record<string, unknown> }).record);
    },
  };
  // The first observation happens `startAgo` before "now".
  clock.now = T0 - (options.startAgo ?? 8 * DAY);
  await w.observe(options.observed ?? 100);
  clock.now = T0;
  if (options.signed !== false) await w.sign();
  if (options.enable !== false && options.signed !== false)
    await act.enable(BOT, { maxPerHour: 5, maxPerDay: 20 });
  return w;
}
const decisions = async (w: World) =>
  (await w.records()).filter((r) => r.type === "auto_decision" && r.event === "allow");

describe("auto-review act: everything holds", { timeout: 60_000 }, () => {
  it("allows one low-risk navigate the rules already allow, and writes the digest to the chain", async () => {
    const w = await world();
    expect(await w.act.tryAutoAllow(input({ digest: digest(7) }))).toBe(true);
    const [record] = await decisions(w);
    expect(record).toMatchObject({
      botId: BOT,
      type: "auto_decision",
      event: "allow",
      kind: "navigate",
      digest: digest(7),
      policyRevision: 4,
    });
    expect(JSON.stringify(record)).not.toContain("docs.good.com");
    const status = await w.act.status(BOT);
    expect(status.shadow).toMatchObject({ chainOk: true, observed: 100, complete: true });
    expect(status.used).toEqual({ hour: 1, day: 1 });
    expect(status.recent[0]).toMatchObject({ event: "allow", digest: digest(7) });
  });

  it("automatic decisions are not shadow observations and never count toward the bar", async () => {
    const w = await world();
    await w.act.tryAutoAllow(input());
    expect((await w.act.status(BOT)).shadow?.observed).toBe(100);
    expect(
      (await w.shadow.read({ actor: "owner", ownerAllowed: () => true })).bots[0]?.observed,
    ).toBe(100);
  });
});

describe(
  "auto-review act: any gate missing asks the Owner and writes nothing",
  { timeout: 60_000 },
  () => {
    const noDecision = async (w: World, over: Partial<ActDecisionInput> = {}) => {
      expect(await w.act.tryAutoAllow(input(over))).toBe(false);
      expect(await decisions(w)).toEqual([]);
    };

    it("a Bot the Owner did not enable", async () => {
      await noDecision(await world({ enable: false }));
    });
    it("no sign-off record, an invalid one, or a different acknowledgement", async () => {
      const w = await world({ signed: false });
      await expect(w.act.enable(BOT, { maxPerHour: 1, maxPerDay: 1 })).rejects.toMatchObject({
        code: "BOT_COMPUTER_DENIED",
      });
      await noDecision(w);
      await writeFile(
        path.join(w.dir, ACT_SIGNOFF_FILE),
        JSON.stringify({
          version: 1,
          scope: "autoreview-act",
          signedOffBy: "x",
          signedOffAt: "2026-11-23",
          acknowledgement: "ok",
        }),
      );
      expect((await w.act.status(BOT)).signedOff).toBe(false);
      await noDecision(w);
      await writeFile(path.join(w.dir, ACT_SIGNOFF_FILE), "not json");
      expect((await w.act.status(BOT)).signedOff).toBe(false);
    });
    it("removing the sign-off record after enabling stops it at once", async () => {
      const w = await world();
      await rm(path.join(w.dir, ACT_SIGNOFF_FILE));
      await noDecision(w);
    });
    it("a Bot still inside the shadow period: 6 days, or 99 actions", async () => {
      await noDecision(await world({ startAgo: 6 * DAY + HOUR }));
      await noDecision(await world({ observed: 99 }));
    });
    it("a new Bot with no shadow history", async () => {
      await noDecision(await world({ observed: 0 }));
    });
    it("a tampered chain, however small the edit", async () => {
      const w = await world();
      const file = path.join(w.dir, "shadow.log");
      const text = await readFile(file, "utf8");
      await writeFile(file, text.replace(/"policyRevision":4/, '"policyRevision":5'));
      expect((await w.act.status(BOT)).shadow?.chainOk).toBe(false);
      await noDecision(w);
    });
    it("an edited or removed automatic decision breaks the chain, so it cannot be hidden", async () => {
      const w = await world();
      await w.act.tryAutoAllow(input({ digest: digest(7) }));
      const file = path.join(w.dir, "shadow.log");
      const text = await readFile(file, "utf8");
      await writeFile(file, text.replace(digest(7), digest(8)));
      expect((await w.act.status(BOT)).shadow?.chainOk).toBe(false);
      const lines = text.trim().split("\n");
      await writeFile(file, `${lines.slice(0, -1).join("\n")}\n`);
      expect((await w.act.status(BOT)).shadow?.chainOk).toBe(false);
      expect(await w.act.tryAutoAllow(input({ digest: digest(9) }))).toBe(false);
    });
    it("a deleted anchor", async () => {
      const w = await world();
      await rm(path.join(w.dir, "head.json"));
      await noDecision(w);
    });
    it("the shadow flag being off: no log at all", async () => {
      const dir = await createTempDir("act-", { cleanup: "manual" });
      dirs.push(dir);
      const off = createBotsAutoReviewShadow({ enabled: false, directory: dir });
      expect(off.log).toBeUndefined();
      const act = createBotsAutoReviewAct({ directory: dir, log: off.log });
      expect(await act.tryAutoAllow(input())).toBe(false);
    });
    it.each(["interact", "download", "upload", "command", "file"] as const)(
      "%s is never low-risk",
      async (kind) => {
        await noDecision(await world(), { kind });
      },
    );
    it("an address the rules deny, an unparseable address and a page already parked on a denied one", async () => {
      const w = await world();
      await noDecision(w, { url: "https://login.evil.com/x" });
      await noDecision(w, { url: "not a url" });
      await noDecision(w, { url: null });
      await noDecision(w, { residentUrl: "https://x.evil.com/" });
    });
    it("an address no allow rule names: the default is not enough, and a blanket * allow is not low-risk", async () => {
      const w = await world();
      await noDecision(w, { url: "https://elsewhere.example/" });
      await noDecision(w, {
        policy: preview([{ effect: "allow", kinds: ["navigate"], pattern: "*" }]),
      });
      await noDecision(w, { policy: preview([], { defaultEffect: "allow" }) });
      await noDecision(w, {
        policy: preview(allowDocs, { defaultEffect: "deny" }),
        url: "https://x.example/",
      });
    });
    it("a deny rule beats an allow rule for the same address", async () => {
      const w = await world();
      await noDecision(w, {
        policy: preview([
          { effect: "allow", kinds: ["navigate"], pattern: "docs.good.com" },
          { effect: "deny", kinds: ["navigate"], pattern: "docs.good.com/a" },
        ]),
      });
    });
    it("a policy that is not in dry-run mode was never about to ask", async () => {
      await noDecision(await world(), { policy: { revision: 4, rules: allowDocs } });
    });
    it("a malformed digest, an unsafe Bot id and a Bot with another id", async () => {
      const w = await world();
      await noDecision(w, { digest: "nothex" });
      await noDecision(w, { botId: "../x" });
      await noDecision(w, { botId: "other-bot" });
    });
    it("a log that cannot be written asks instead", async () => {
      const w = await world();
      const act = createBotsAutoReviewAct({
        directory: w.dir,
        log: {
          snapshot: () => w.shadow.log!.snapshot(),
          append: async () => ({ status: "failed" }),
        },
        now: () => w.clock.now,
      });
      expect(await act.tryAutoAllow(input())).toBe(false);
      expect(await decisions(w)).toEqual([]);
    });
    it("a decision that takes too long asks, and does not block the next one", async () => {
      const w = await world();
      vi.useFakeTimers();
      let first = true;
      const act = createBotsAutoReviewAct({
        directory: w.dir,
        log: {
          snapshot: () =>
            first ? ((first = false), new Promise(() => {})) : w.shadow.log!.snapshot(),
          append: (draft) => w.shadow.log!.append(draft),
        },
        now: () => w.clock.now,
      });
      const stuck = act.tryAutoAllow(input());
      await vi.advanceTimersByTimeAsync(3500);
      expect(await stuck).toBe(false);
      vi.useRealTimers();
      expect(await act.tryAutoAllow(input())).toBe(true);
    });
  },
);

describe("auto-review act: limits, streak and kill switch", { timeout: 60_000 }, () => {
  it("stops at the per-hour limit and recovers when the hour passes", async () => {
    const w = await world();
    await w.act.disable(BOT);
    await w.act.enable(BOT, { maxPerHour: 2, maxPerDay: 20 });
    expect(await w.act.tryAutoAllow(input({ digest: digest(1) }))).toBe(true);
    expect(await w.act.tryAutoAllow(input({ digest: digest(2) }))).toBe(true);
    w.act.noteOwnerAnswered(BOT);
    expect(await w.act.tryAutoAllow(input({ digest: digest(3) }))).toBe(false);
    expect(await decisions(w)).toHaveLength(2);
    w.clock.now += HOUR + 1000;
    expect(await w.act.tryAutoAllow(input({ digest: digest(4) }))).toBe(true);
  });
  it("stops at the per-day limit, counted from the chain so a restart does not reset it", async () => {
    const w = await world();
    await w.act.disable(BOT);
    await w.act.enable(BOT, { maxPerHour: 2, maxPerDay: 3 });
    for (const n of [1, 2])
      expect(await w.act.tryAutoAllow(input({ digest: digest(n) }))).toBe(true);
    w.clock.now += 2 * HOUR;
    w.act.noteOwnerAnswered(BOT);
    expect(await w.act.tryAutoAllow(input({ digest: digest(3) }))).toBe(true);
    w.clock.now += 2 * HOUR;
    const restarted = createBotsAutoReviewAct({
      directory: w.dir,
      log: w.shadow.log,
      now: () => w.clock.now,
    });
    expect(await restarted.tryAutoAllow(input({ digest: digest(4) }))).toBe(false);
  });
  it("concurrent decisions cannot both take the last slot", async () => {
    const w = await world();
    await w.act.disable(BOT);
    await w.act.enable(BOT, { maxPerHour: 1, maxPerDay: 1 });
    const results = await Promise.all(
      [1, 2, 3].map((n) => w.act.tryAutoAllow(input({ digest: digest(n) }))),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await decisions(w)).toHaveLength(1);
  });
  it("an unattended chain cannot keep approving: after the streak it asks until the Owner answers", async () => {
    const w = await world();
    await w.act.disable(BOT);
    await w.act.enable(BOT, { maxPerHour: 20, maxPerDay: 200 });
    for (let n = 1; n <= ACT_MAX_UNATTENDED_STREAK; n += 1)
      expect(await w.act.tryAutoAllow(input({ digest: digest(n) }))).toBe(true);
    expect(await w.act.tryAutoAllow(input({ digest: digest(9) }))).toBe(false);
    w.act.noteOwnerAnswered(BOT);
    expect(await w.act.tryAutoAllow(input({ digest: digest(10) }))).toBe(true);
  });
  it("limits must be stated, whole, within the ceiling, and the day at least the hour", async () => {
    const w = await world({ enable: false });
    for (const bad of [
      { maxPerHour: 0, maxPerDay: 1 },
      { maxPerHour: 21, maxPerDay: 30 },
      { maxPerHour: 1, maxPerDay: 201 },
      { maxPerHour: 5, maxPerDay: 4 },
      { maxPerHour: 1.5, maxPerDay: 2 },
      { maxPerHour: Number.NaN, maxPerDay: 2 },
      {} as never,
    ])
      await expect(w.act.enable(BOT, bad)).rejects.toMatchObject({ code: "BOT_COMPUTER_INVALID" });
    expect((await w.act.status(BOT)).setting).toBeNull();
  });
  it("revoking one Bot takes effect on the very next action, and needs no sign-off", async () => {
    const w = await world();
    expect(await w.act.tryAutoAllow(input())).toBe(true);
    await rm(path.join(w.dir, ACT_SIGNOFF_FILE));
    await w.act.disable(BOT);
    expect(await w.act.tryAutoAllow(input({ digest: digest(2) }))).toBe(false);
    const events = (await w.records())
      .filter((r) => r.type === "auto_decision")
      .map((r) => r.event);
    expect(events).toEqual(["enabled", "allow", "disabled"]);
  });
  it("the kill switch turns every Bot off at once, even if the settings file is broken", async () => {
    const w = await world();
    await w.act.enable("bot-2", { maxPerHour: 1, maxPerDay: 1 });
    await writeFile(path.join(w.dir, "settings.json"), "{broken");
    await w.act.killAll();
    expect(await w.act.tryAutoAllow(input())).toBe(false);
    expect((await w.act.status(BOT)).setting).toBeNull();
    expect((await w.records()).some((r) => r.event === "killed")).toBe(true);
    // Turning it on again is a fresh, explicit Owner act.
    await w.act.enable(BOT, { maxPerHour: 1, maxPerDay: 1 });
    expect(await w.act.tryAutoAllow(input({ digest: digest(5) }))).toBe(true);
  });
  it("a corrupt settings file is not an enabled Bot", async () => {
    const w = await world();
    await writeFile(
      path.join(w.dir, "settings.json"),
      JSON.stringify({
        version: 1,
        bots: { [BOT]: { maxPerHour: 999, maxPerDay: 1, enabledAt: 0 } },
      }),
    );
    expect(await w.act.tryAutoAllow(input())).toBe(false);
  });
  it("hidden until signed off: nothing but that fact is revealed", async () => {
    const w = await world({ signed: false, enable: false });
    expect(await w.act.status(BOT)).toEqual({
      signedOff: false,
      setting: null,
      shadow: null,
      used: null,
      recent: [],
    });
  });
});
