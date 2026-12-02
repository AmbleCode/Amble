import { describe, expect, test } from "vitest";
import type { SongTrackingInput } from "@getpaseo/protocol/song-tracking";
import type { RouteAttempt } from "./access.js";
import {
  BotsTrackingService,
  TRACKING_PAUSE_AFTER_FAILURES,
  type TrackingPorts,
} from "./service.js";
import type { TrackingState, TrackingStore } from "./store.js";

const owner = { actor: "owner" as const, current: () => true };
const input = (extra: Partial<SongTrackingInput> = {}): SongTrackingInput => ({
  botId: "bot-1",
  title: "Stock",
  url: "https://shop.example.org/item",
  condition: { kind: "change" },
  intervalMinutes: 30,
  ...extra,
});

class MemoryStore implements TrackingStore {
  json: string | null = null;
  failSave = false;
  async load() {
    return this.json === null ? null : JSON.parse(this.json);
  }
  async save(state: TrackingState) {
    if (this.failSave) throw new Error("disk");
    this.json = JSON.stringify(state);
  }
}

interface Harness {
  service: BotsTrackingService;
  store: MemoryStore;
  clock: { now: number };
  events: string[];
  notes: string[];
  audit: Array<{ botId: string; kind: string; sourceId: string | null; action: string }>;
  failed: Array<{ runId: string; reason: string }>;
  page: { text: string | Error; url?: string };
  routes: { connection: RouteAttempt; browser: RouteAttempt };
  calls: { public: number; connection: number; browser: number; signIn: number };
  authorized: Set<string>;
  failNotify: { on: boolean };
  failAudit: { on: boolean };
  gate: { wait: Promise<void> | null };
}

function harness(overrides: Partial<TrackingPorts> = {}, store = new MemoryStore()): Harness {
  const h = {} as Harness;
  h.store = store;
  h.clock = { now: 1_000_000 };
  h.events = [];
  h.notes = [];
  h.audit = [];
  h.failed = [];
  h.page = { text: "Welcome\nIn stock" };
  h.routes = { connection: { kind: "none" }, browser: { kind: "none" } };
  h.calls = { public: 0, connection: 0, browser: 0, signIn: 0 };
  h.authorized = new Set(["bot-1"]);
  h.failNotify = { on: false };
  h.failAudit = { on: false };
  h.gate = { wait: null };
  let ids = 0;
  h.service = new BotsTrackingService({
    store,
    now: () => h.clock.now,
    newId: () => `t${++ids}`,
    authorizeBot: async (id) => h.authorized.has(id),
    access: {
      readPublic: async (_bot, url) => {
        h.events.push("read:public");
        h.calls.public += 1;
        if (h.gate.wait) await h.gate.wait;
        if (h.page.text instanceof Error) throw h.page.text;
        return { url: h.page.url ?? url, text: h.page.text };
      },
      readConnection: async () => {
        h.calls.connection += 1;
        h.events.push("read:connection");
        return h.routes.connection;
      },
      readBrowser: async () => {
        h.calls.browser += 1;
        h.events.push("read:browser");
        return h.routes.browser;
      },
    },
    notify: async (_bot, text) => {
      if (h.failNotify.on) throw new Error("chat unavailable");
      h.notes.push(text);
    },
    audit: {
      startRun: async (binding) => {
        if (h.failAudit.on) throw new Error("audit unwritable");
        h.events.push("audit:start");
        h.audit.push({
          botId: binding.botId,
          kind: binding.initiator.kind,
          sourceId: binding.initiator.sourceId,
          action: binding.action,
        });
        return `run-${h.audit.length}`;
      },
      failRun: async (runId, reason) => {
        h.failed.push({ runId, reason: String(reason) });
      },
    },
    requestSignIn: async () => {
      h.calls.signIn += 1;
      return "requested";
    },
    ...overrides,
  });
  return h;
}

const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: Error) => error.message,
  );
const publicError = (code: string) => Object.assign(new Error(code), { code });
async function create(h: Harness, extra: Partial<SongTrackingInput> = {}) {
  const result = await h.service.execute(owner, { action: "create", tracking: input(extra) });
  if (result.type !== "tracking") throw new Error("expected tracking");
  return result.tracking;
}
const check = (h: Harness, id: string) => h.service.execute(owner, { action: "check", id });
const resume = (h: Harness, id: string) =>
  h.service.execute(owner, { action: "set_status", id, status: "active" });
const list = async (h: Harness) => {
  const result = await h.service.execute(owner, { action: "list" });
  if (result.type !== "list") throw new Error("expected list");
  return result.trackings;
};

describe("Owner-only enforcement", () => {
  test("an agent access is denied on every action", async () => {
    const h = harness();
    const agent = { actor: "agent" as const, current: () => true };
    for (const request of [
      { action: "list" },
      { action: "create", tracking: input() },
      { action: "set_status", id: "t1", status: "active" },
      { action: "check", id: "t1" },
      { action: "remove", id: "t1" },
      { action: "request_sign_in", id: "t1" },
    ])
      expect(await codeOf(h.service.execute(agent, request))).toBe("SONG_TRACKING_DENIED");
    expect(h.calls.public).toBe(0);
    expect(h.store.json).toBeNull();
  });
  test("a stale or Viewer-style access (current() false) is denied", async () => {
    const h = harness();
    const stale = { actor: "owner" as const, current: () => false };
    expect(await codeOf(h.service.execute(stale, { action: "list" }))).toBe("SONG_TRACKING_DENIED");
  });
  test("authority lost mid-request refuses the reply", async () => {
    const h = harness();
    let live = true;
    const dying = { actor: "owner" as const, current: () => live };
    const pending = h.service.execute(dying, { action: "create", tracking: input() });
    live = false;
    expect(await codeOf(pending)).toBe("SONG_TRACKING_DENIED");
  });
  test("a Bot that is not the Owner's is refused", async () => {
    const h = harness();
    expect(
      await codeOf(
        h.service.execute(owner, { action: "create", tracking: input({ botId: "other" }) }),
      ),
    ).toBe("SONG_TRACKING_DENIED");
  });
  test("an unknown request or extra field is invalid", async () => {
    const h = harness();
    expect(await codeOf(h.service.execute(owner, { action: "run_script" }))).toBe(
      "SONG_TRACKING_INVALID",
    );
    expect(await codeOf(h.service.execute(owner, { action: "list", password: "x" }))).toBe(
      "SONG_TRACKING_INVALID",
    );
  });
});

describe("creating", () => {
  test("a new Tracking is paused with no schedule until the Owner resumes it", async () => {
    const h = harness();
    const tracking = await create(h);
    expect(tracking).toMatchObject({
      status: "paused",
      nextCheckAt: null,
      intervalMinutes: 30,
      checks: 0,
    });
    h.clock.now += 10 * 3_600_000;
    await h.service.tick();
    expect(h.calls.public).toBe(0);
  });
  test("the interval is the Owner's, never below 15 minutes, with no default", async () => {
    const h = harness();
    for (const intervalMinutes of [14, 0, -5, 1.5, undefined])
      expect(
        await codeOf(
          h.service.execute(owner, {
            action: "create",
            tracking: { ...input(), intervalMinutes },
          }),
        ),
      ).toBe("SONG_TRACKING_INVALID");
    expect((await create(h, { intervalMinutes: 15 })).intervalMinutes).toBe(15);
  });
  test("addresses that are private, credentialed or credential-shaped are refused", async () => {
    const h = harness();
    for (const url of [
      "http://localhost/admin",
      "http://192.168.0.1/",
      "https://user:pw@shop.example.org/",
      "ftp://shop.example.org/",
      "https://shop.example.org/feed?token=abc123",
      "https://shop.example.org/feed?x=sk-abcdefghijklmnopqrstuvwxyz",
      "https://shop.example.org/feed?session=1",
    ])
      expect(
        await codeOf(h.service.execute(owner, { action: "create", tracking: input({ url }) })),
        url,
      ).toBe("SONG_TRACKING_INVALID");
  });
  test("the per-Bot and total limits hold", async () => {
    const h = harness();
    h.authorized.add("bot-2").add("bot-3");
    for (let i = 0; i < 10; i++) await create(h, { title: `a${i}` });
    expect(await codeOf(h.service.execute(owner, { action: "create", tracking: input() }))).toBe(
      "SONG_TRACKING_LIMIT",
    );
    for (let i = 0; i < 10; i++) await create(h, { botId: "bot-2", title: `b${i}` });
    expect(
      await codeOf(
        h.service.execute(owner, { action: "create", tracking: input({ botId: "bot-3" }) }),
      ),
    ).toBe("SONG_TRACKING_LIMIT");
  });
  test("an unwritable store creates nothing", async () => {
    const h = harness();
    h.store.failSave = true;
    expect(await codeOf(h.service.execute(owner, { action: "create", tracking: input() }))).toBe(
      "SONG_TRACKING_UNAVAILABLE",
    );
    expect(await list(h)).toEqual([]);
  });
  test("a damaged store is reported and left as it is", async () => {
    const store = new MemoryStore();
    store.json = JSON.stringify({ version: 1, records: [{ id: "x" }] });
    const h = harness({}, store);
    expect(await codeOf(h.service.execute(owner, { action: "list" }))).toBe(
      "SONG_TRACKING_UNAVAILABLE",
    );
    expect(await codeOf(create(h))).toBe("SONG_TRACKING_UNAVAILABLE");
    expect(store.json).toBe(JSON.stringify({ version: 1, records: [{ id: "x" }] }));
  });
});

describe("a check", () => {
  test("Check now works on a paused Tracking, writes the audit row first and keeps it paused", async () => {
    const h = harness();
    const { id } = await create(h);
    const result = await check(h, id);
    expect(result.type === "tracking" && result.tracking).toMatchObject({
      status: "paused",
      nextCheckAt: null,
      checks: 1,
      lastResult: { outcome: "baseline", route: "public", notified: false },
    });
    expect(h.events.slice(0, 2)).toEqual(["audit:start", "read:public"]);
    expect(h.audit).toEqual([
      { botId: "bot-1", kind: "person", sourceId: id, action: "tracking.check" },
    ]);
  });
  test("an unwritable audit fails the check before any read", async () => {
    const h = harness();
    const { id } = await create(h);
    h.failAudit.on = true;
    const result = await check(h, id);
    expect(h.calls.public).toBe(0);
    expect(result.type === "tracking" && result.tracking.lastResult).toMatchObject({
      outcome: "failed",
      code: "TRACKING_AUDIT_UNAVAILABLE",
    });
  });
  test("the audit row names no page address, and a failed check adds a failed row", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = publicError("SONG_RESEARCH_LIMIT");
    await check(h, id);
    expect(JSON.stringify(h.audit)).not.toContain("shop.example.org");
    expect(h.failed).toEqual([{ runId: "run-1", reason: "SONG_RESEARCH_LIMIT" }]);
  });
  test("Resume checks right away, then every interval; missed windows run once", async () => {
    const h = harness();
    const { id } = await create(h, { intervalMinutes: 30 });
    await resume(h, id);
    await h.service.tick();
    expect(h.calls.public).toBe(1);
    expect(h.audit[0]).toMatchObject({ kind: "schedule", sourceId: id });
    await h.service.tick();
    expect(h.calls.public).toBe(1);
    h.clock.now += 29 * 60_000;
    await h.service.tick();
    expect(h.calls.public).toBe(1);
    h.clock.now += 2 * 60_000;
    await h.service.tick();
    expect(h.calls.public).toBe(2);
    // The computer slept for two days: one check, not a catch-up.
    h.clock.now += 48 * 3_600_000;
    await h.service.tick();
    await h.service.tick();
    expect(h.calls.public).toBe(3);
    const [row] = await list(h);
    expect(row!.nextCheckAt).toBe(h.clock.now + 30 * 60_000);
  });
  test("a second Check now on the same Tracking is busy; reads never overlap", async () => {
    const h = harness();
    const { id } = await create(h);
    let release!: () => void;
    h.gate.wait = new Promise<void>((resolve) => (release = resolve));
    const first = check(h, id);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect((await list(h))[0]!.checking).toBe(true);
    expect(await codeOf(check(h, id))).toBe("SONG_TRACKING_BUSY");
    release();
    await first;
    expect(h.calls.public).toBe(1);
  });
  test("the timer runs due Trackings one at a time", async () => {
    const h = harness();
    const a = await create(h, { title: "a" });
    const b = await create(h, { title: "b" });
    await resume(h, a.id);
    await resume(h, b.id);
    let active = 0;
    let most = 0;
    const original = h.gate;
    void original;
    let release!: () => void;
    h.gate.wait = new Promise<void>((resolve) => (release = resolve));
    const ticking = h.service.tick();
    await new Promise((resolve) => setTimeout(resolve, 10));
    active = h.calls.public;
    most = Math.max(most, active);
    release();
    await ticking;
    expect(most).toBe(1);
    expect(h.calls.public).toBe(2);
  });
  test("a check removed or paused while it reads is never undone by it", async () => {
    const h = harness();
    const a = await create(h, { title: "a" });
    const b = await create(h, { title: "b" });
    await resume(h, a.id);
    await resume(h, b.id);
    let release!: () => void;
    h.gate.wait = new Promise<void>((resolve) => (release = resolve));
    const first = h.service.runCheck(a.id, "schedule");
    const second = h.service.runCheck(b.id, "schedule");
    await new Promise((resolve) => setTimeout(resolve, 10));
    await h.service.execute(owner, { action: "set_status", id: a.id, status: "paused" });
    await h.service.execute(owner, { action: "remove", id: b.id });
    release();
    await Promise.all([first, second]);
    const rows = await list(h);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: a.id, status: "paused", nextCheckAt: null, checks: 1 });
  });
  test("a Tracking whose Bot lost authority fails without a read result and is not a sign-in", async () => {
    const h = harness();
    const { id } = await create(h);
    h.authorized.delete("bot-1");
    const row = await check(h, id);
    expect(row.type === "tracking" && row.tracking.lastResult).toMatchObject({
      outcome: "failed",
      code: "SONG_TRACKING_DENIED",
    });
    expect(h.calls.public).toBe(0);
  });
});

describe("alerts and recovery (monitor-recovery)", () => {
  test("a change tells the Owner once, with what changed", async () => {
    const h = harness();
    const { id } = await create(h);
    await check(h, id);
    h.page.text = "Welcome\nSold out";
    const result = await check(h, id);
    expect(result.type === "tracking" && result.tracking.lastResult).toMatchObject({
      outcome: "matched",
      notified: true,
    });
    expect(h.notes).toHaveLength(1);
    expect(h.notes[0]).toContain("Sold out");
    await check(h, id);
    await h.service.tick();
    await h.service.tick();
    expect(h.notes).toHaveLength(1);
  });
  test("recurring changes each alert once; unchanged pages stay quiet", async () => {
    const h = harness();
    const { id } = await create(h);
    for (const text of ["Sold out", "Available now", "Sold out", "Available now"]) {
      h.page.text = text;
      await check(h, id);
      await h.service.tick();
      await h.service.tick();
    }
    expect(h.notes).toHaveLength(3);
    await check(h, id);
    await check(h, id);
    expect(h.notes).toHaveLength(3);
  });
  test("contains and price alert on the rising edge", async () => {
    for (const [condition, pages, alerts] of [
      [
        { kind: "contains", text: "available now" },
        ["Sold out", "Available now", "Sold out", "Available now"],
        2,
      ],
      [{ kind: "price", below: 50 }, ["Price: $80", "Price: $40", "Price: $80", "Price: $40"], 2],
    ] as const) {
      const h = harness();
      const { id } = await create(h, { condition });
      for (const text of pages) {
        h.page.text = text;
        await check(h, id);
        await h.service.tick();
      }
      expect(h.notes).toHaveLength(alerts);
    }
  });
  test("a note that could not be delivered is delivered once on the next tick", async () => {
    const h = harness();
    const { id } = await create(h);
    await check(h, id);
    h.failNotify.on = true;
    h.page.text = "Changed";
    await check(h, id);
    expect(h.notes).toHaveLength(0);
    h.failNotify.on = false;
    await h.service.tick();
    await h.service.tick();
    expect(h.notes).toHaveLength(1);
  });
  test("after a restart a committed but undelivered note is delivered exactly once", async () => {
    const store = new MemoryStore();
    const first = harness({}, store);
    const { id } = await create(first);
    await check(first, id);
    first.failNotify.on = true;
    first.page.text = "Changed";
    await check(first, id);
    expect(first.notes).toHaveLength(0);
    const second = harness({}, store);
    await second.service.tick();
    await second.service.tick();
    expect(second.notes).toHaveLength(1);
    const third = harness({}, store);
    await third.service.tick();
    expect(third.notes).toHaveLength(0);
  });
  test("the baseline moves with the outcome, so the next check compares with it", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = "One";
    await check(h, id);
    h.page.text = "Two";
    await check(h, id);
    const again = await check(h, id);
    expect(again.type === "tracking" && again.tracking.lastResult?.outcome).toBe("unchanged");
  });
  test("five failed checks in a row pause it with one note; Resume forgets them", async () => {
    const h = harness();
    const { id } = await create(h);
    await resume(h, id);
    h.page.text = publicError("SONG_RESEARCH_LIMIT");
    for (let failure = 1; failure <= TRACKING_PAUSE_AFTER_FAILURES; failure++) {
      h.clock.now += 31 * 60_000;
      await h.service.tick();
      const [row] = await list(h);
      expect(row!.failures).toBe(failure);
    }
    const [paused] = await list(h);
    expect(paused).toMatchObject({ status: "paused", nextCheckAt: null });
    expect(h.notes.filter((text) => text.includes("paused"))).toHaveLength(1);
    h.clock.now += 5 * 3_600_000;
    await h.service.tick();
    await h.service.tick();
    expect(h.notes).toHaveLength(1);
    h.page.text = "Back";
    await resume(h, id);
    await h.service.tick();
    const [resumed] = await list(h);
    expect(resumed).toMatchObject({ status: "active", failures: 0 });
    expect(resumed!.lastResult?.outcome).toBe("baseline");
  });
});

describe("access order, logins and Needs sign-in", () => {
  test("a public page is read without touching a connection or the browser", async () => {
    const h = harness();
    const { id } = await create(h);
    await check(h, id);
    expect(h.calls).toMatchObject({ public: 1, connection: 0, browser: 0 });
  });
  test("a page that is not public tries an existing connection first", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = publicError("SONG_RESEARCH_UNAVAILABLE");
    h.routes.connection = {
      kind: "text",
      page: { url: "https://shop.example.org/item", text: "Orders: 3" },
    };
    h.routes.browser = {
      kind: "text",
      page: { url: "https://shop.example.org/item", text: "Browser text" },
    };
    const result = await check(h, id);
    expect(result.type === "tracking" && result.tracking.lastResult?.route).toBe("connection");
    expect(h.events.filter((e) => e.startsWith("read:"))).toEqual([
      "read:public",
      "read:connection",
    ]);
    expect(h.calls.browser).toBe(0);
  });
  test("with no connection it uses the Bot's browser, and then skips the anonymous read", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = publicError("SONG_RESEARCH_UNAVAILABLE");
    h.routes.browser = {
      kind: "text",
      page: { url: "https://shop.example.org/item", text: "Orders: 3" },
    };
    await check(h, id);
    expect(h.events.filter((e) => e.startsWith("read:"))).toEqual([
      "read:public",
      "read:connection",
      "read:browser",
    ]);
    h.events.length = 0;
    await check(h, id);
    expect(h.events.filter((e) => e.startsWith("read:"))).toEqual([
      "read:connection",
      "read:browser",
    ]);
    expect((await list(h))[0]!.lastResult).toMatchObject({
      route: "browser",
      outcome: "unchanged",
    });
  });
  test("a login wall with no connection or browser access shows Needs sign-in and stops", async () => {
    const h = harness();
    const { id } = await create(h);
    await resume(h, id);
    h.page.text = "Sign in\nEmail\nPassword";
    await h.service.tick();
    const [row] = await list(h);
    expect(row).toMatchObject({
      needsSignIn: true,
      status: "active",
      nextCheckAt: null,
      lastResult: { outcome: "needs_sign_in", code: "TRACKING_NEEDS_SIGN_IN", route: null },
    });
    expect(h.failed.at(-1)?.reason).toBe("TRACKING_NEEDS_SIGN_IN");
    const reads = h.calls.public;
    h.clock.now += 10 * 3_600_000;
    await h.service.tick();
    await h.service.tick();
    expect(h.calls.public).toBe(reads);
    expect(h.notes.filter((text) => text.includes("sign in"))).toHaveLength(1);
    expect(row!.failures).toBe(0);
  });
  test("an expired sign-in in the Bot's browser is Needs sign-in; nothing is retried", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = publicError("SONG_RESEARCH_UNAVAILABLE");
    h.routes.browser = {
      kind: "text",
      page: { url: "https://shop.example.org/item", text: "Orders" },
    };
    await check(h, id);
    h.routes.browser = {
      kind: "text",
      page: { url: "https://shop.example.org/login?next=/item", text: "Welcome" },
    };
    await resume(h, id);
    await h.service.tick();
    expect((await list(h))[0]).toMatchObject({ needsSignIn: true, nextCheckAt: null });
    const browserReads = h.calls.browser;
    h.clock.now += 3_600_000;
    await h.service.tick();
    expect(h.calls.browser).toBe(browserReads);
  });
  test("a page that is just unreadable is a failure, not a claim about sign-in", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = publicError("SONG_RESEARCH_UNAVAILABLE");
    const result = await check(h, id);
    expect(result.type === "tracking" && result.tracking).toMatchObject({
      needsSignIn: false,
      failures: 1,
      lastResult: { outcome: "failed", code: "SONG_RESEARCH_UNAVAILABLE" },
    });
  });
  test("a refused address is never handed to the browser", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = publicError("SONG_RESEARCH_NETWORK_DENIED");
    h.routes.browser = { kind: "text", page: { url: "https://shop.example.org/item", text: "x" } };
    await check(h, id);
    expect(h.calls.browser).toBe(0);
  });
  test("a wait on someone else (approval, busy browser) does not count as a failure", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = publicError("SONG_RESEARCH_UNAVAILABLE");
    h.routes.connection = {
      kind: "error",
      code: "TRACKING_CONNECTION_APPROVAL_REQUIRED",
      counts: false,
    };
    const result = await check(h, id);
    expect(result.type === "tracking" && result.tracking).toMatchObject({
      failures: 0,
      lastResult: { outcome: "failed", code: "TRACKING_CONNECTION_APPROVAL_REQUIRED" },
    });
  });
  test("Check now and Resume try again after the Owner signs in", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = "Sign in\nPassword";
    await check(h, id);
    expect((await list(h))[0]!.needsSignIn).toBe(true);
    h.page.text = "Orders: 3";
    const result = await check(h, id);
    expect(result.type === "tracking" && result.tracking).toMatchObject({
      needsSignIn: false,
      lastResult: { outcome: "baseline" },
    });
  });
  test("request_sign_in raises the existing help request with no credential anywhere", async () => {
    const seen: unknown[] = [];
    const h = harness({
      requestSignIn: async (...args) => {
        seen.push(args);
        return "requested";
      },
    });
    const { id } = await create(h);
    const result = await h.service.execute(owner, { action: "request_sign_in", id });
    expect(result).toEqual({ type: "sign_in", id, status: "requested" });
    expect(seen).toEqual([
      [
        "bot-1",
        "https://shop.example.org/item",
        { kind: "person", sourceId: id },
        'Sign in to keep tracking "Stock".',
      ],
    ]);
    const none = harness({ requestSignIn: undefined });
    const row = await create(none);
    expect(await none.service.execute(owner, { action: "request_sign_in", id: row.id })).toEqual({
      type: "sign_in",
      id: row.id,
      status: "unavailable",
    });
  });
  test("no password, cookie or token reaches the store, the notes, the audit or the result", async () => {
    const h = harness();
    const { id } = await create(h);
    h.page.text = [
      "Account",
      "Bearer abcdefghijklmnop1234",
      "password: hunter2hunter2",
      "session=abcdef0123456789abcdef",
      "Balance 10",
    ].join("\n");
    await check(h, id);
    h.page.text = h.page.text.replace("Balance 10", "Balance 12");
    const result = await check(h, id);
    const everything = JSON.stringify([h.store.json, h.notes, h.audit, h.failed, result]);
    for (const secret of ["abcdefghijklmnop1234", "hunter2hunter2", "abcdef0123456789abcdef"])
      expect(everything).not.toContain(secret);
    expect(h.notes[0]).toContain("Balance 12");
  });
});

describe("remove", () => {
  test("removing deletes the record", async () => {
    const h = harness();
    const { id } = await create(h);
    expect(await h.service.execute(owner, { action: "remove", id })).toEqual({
      type: "removed",
      id,
    });
    expect(await list(h)).toEqual([]);
    expect(await codeOf(check(h, id))).toBe("SONG_TRACKING_NOT_FOUND");
  });
});
