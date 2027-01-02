import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { ProactiveNudges } from "./service.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

function setup(
  quietHours: { start: string; end: string } | null = null,
  now = new Date(2026, 11, 18, 12, 0),
) {
  const home = createTempDirSync("amble-nudges-", { cleanup: "manual" });
  dirs.push(home);
  const notifications: Array<{ agentId: string; title: string; body: string }> = [];
  let clock = now;
  const nudges = new ProactiveNudges({
    home,
    appendNotification: async (agentId, title, body) =>
      void notifications.push({ agentId, title, body }),
    quietHours: () => quietHours,
    now: () => clock,
  });
  return {
    home,
    nudges,
    notifications,
    setNow: (next: Date) => {
      clock = next;
    },
  };
}

const input = (now: Date, overrides: Partial<Parameters<ProactiveNudges["consider"]>[0]> = {}) => ({
  agentId: "agent-1",
  title: "Invoice needs approval",
  evidenceKey: "inbox:123",
  evidenceSummary: "A new invoice is waiting for approval.",
  preparation: "Drafted the approval reply for the person to send.",
  observedAt: now.toISOString(),
  ...overrides,
});

describe("ProactiveNudges", () => {
  test("delivers one prepared nudge and never repeats it while unanswered", async () => {
    const now = new Date(2026, 11, 18, 12, 0);
    const h = setup(null, now);
    const first = await h.nudges.consider(input(now));
    expect(first.status).toBe("delivered");
    expect(h.notifications).toHaveLength(1);
    const second = await h.nudges.consider(input(now, { evidenceSummary: "Still waiting." }));
    expect(second.status).toBe("awaiting_person");
    expect(h.notifications).toHaveLength(1);
  });

  test("holds routine nudges during quiet hours but lets an urgent one through", async () => {
    const night = new Date(2026, 11, 18, 23, 0);
    const h = setup({ start: "22:00", end: "08:00" }, night);
    const held = await h.nudges.consider(input(night));
    expect(held).toMatchObject({ status: "held" });
    expect(h.notifications).toHaveLength(0);
    expect(held.status === "held" ? Date.parse(held.until) : 0).toBeGreaterThan(night.getTime());
    const urgent = await h.nudges.consider(
      input(night, { title: "Urgent deadline", urgent: true }),
    );
    expect(urgent.status).toBe("delivered");
    expect(h.notifications).toHaveLength(1);
  });

  test("a held nudge goes out after quiet hours with the same fresh check", async () => {
    const night = new Date(2026, 11, 18, 23, 0);
    const h = setup({ start: "22:00", end: "08:00" }, night);
    await expect(h.nudges.consider(input(night))).resolves.toMatchObject({ status: "held" });
    const morning = new Date(2026, 11, 19, 8, 30);
    h.setNow(morning);
    await expect(h.nudges.consider(input(morning))).resolves.toMatchObject({ status: "delivered" });
    expect(h.notifications).toHaveLength(1);
  });

  test("a person's message marks a shown nudge answered and new evidence can nudge again", async () => {
    const now = new Date(2026, 11, 18, 12, 0);
    const h = setup(null, now);
    await h.nudges.consider(input(now));
    await h.nudges.personSpoke("agent-1", "Thanks, approved.");
    expect((await h.nudges.list("agent-1"))[0]?.state).toBe("answered");
    // Same evidence stays quiet; changed evidence may nudge again.
    await expect(h.nudges.consider(input(now))).resolves.toMatchObject({ status: "unchanged" });
    // Past the chat hold.
    const later = new Date(2026, 11, 18, 12, 11);
    h.setNow(later);
    await expect(
      h.nudges.consider(input(later, { evidenceSummary: "A second invoice arrived." })),
    ).resolves.toMatchObject({ status: "delivered" });
  });

  test("rejects stale evidence, missing preparation, and persists a dismissed matter", async () => {
    const now = new Date(2026, 11, 18, 12, 0);
    const h = setup(null, now);
    await expect(
      h.nudges.consider(
        input(now, { observedAt: new Date(now.getTime() - 30 * 60_000).toISOString() }),
      ),
    ).resolves.toMatchObject({ status: "stale_evidence" });
    await expect(h.nudges.consider(input(now, { preparation: "  " }))).resolves.toMatchObject({
      status: "not_ready",
    });
    const delivered = await h.nudges.consider(input(now));
    expect(delivered.status).toBe("delivered");
    if (delivered.status !== "delivered") return;
    await expect(h.nudges.dismiss("agent-1", delivered.matterId)).resolves.toBe(true);
    await expect(
      h.nudges.consider(input(now, { title: "Invoice needs approval" })),
    ).resolves.toMatchObject({
      status: "dismissed",
    });
    const reloaded = new ProactiveNudges({
      home: h.home,
      appendNotification: async () => undefined,
      now: () => now,
    });
    expect((await reloaded.list("agent-1"))[0]?.state).toBe("dismissed");
  });
});

describe("held nudges", () => {
  const range = { start: "22:00", end: "08:00" };
  const night = new Date(2026, 11, 18, 23, 0);
  const morning = new Date(2026, 11, 19, 8, 1);

  function host(home: string, options: { fail?: () => boolean; gone?: boolean } = {}) {
    const shown: { title: string; body: string }[] = [];
    let clock = night;
    let quiet: typeof range | null = range;
    const nudges = new ProactiveNudges({
      home,
      appendNotification: async (_agentId, title, body) => {
        if (options.fail?.()) throw new Error("no chat");
        shown.push({ title, body });
      },
      quietHours: () => quiet,
      chatGone: async () => options.gone === true,
      now: () => clock,
      heldCheckMs: 5,
    });
    hosts.push(nudges);
    return {
      nudges,
      shown,
      setNow: (next: Date) => {
        clock = next;
      },
      setQuiet: (next: typeof range | null) => {
        quiet = next;
      },
    };
  }

  const hosts: ProactiveNudges[] = [];
  afterEach(async () => {
    for (const nudges of hosts.splice(0)) await nudges.stop();
  });

  const home = () => {
    const dir = createTempDirSync("amble-held-nudges-", { cleanup: "manual" });
    dirs.push(dir);
    return dir;
  };

  test("are sent by the host once quiet hours end, and only once", async () => {
    const h = host(home());
    await h.nudges.start();
    await expect(h.nudges.consider(input(night))).resolves.toMatchObject({ status: "held" });
    expect(h.shown).toHaveLength(0);
    h.setNow(morning);
    await expect.poll(() => h.shown.length, { timeout: 10_000 }).toBe(1);
    expect(h.shown[0]!.body).toContain("Held during quiet hours; last checked");
    await h.nudges.sendDue();
    await expect(h.nudges.consider(input(morning))).resolves.toMatchObject({
      status: "awaiting_person",
    });
    expect(h.shown).toHaveLength(1);
  });

  test("are sent after a restart, once", async () => {
    const dir = home();
    const before = host(dir);
    await before.nudges.consider(input(night));
    const after = host(dir);
    after.setNow(morning);
    await after.nudges.start();
    expect(after.shown).toHaveLength(1);
    const again = host(dir);
    again.setNow(morning);
    await again.nudges.start();
    expect(again.shown).toHaveLength(0);
  });

  test("stopping waits for a send in progress to be saved", async () => {
    const dir = home();
    let release = () => {};
    const slow = new ProactiveNudges({
      home: dir,
      appendNotification: () => new Promise<void>((resolve) => (release = resolve)),
      quietHours: () => range,
      now: () => night,
    });
    await slow.consider(input(night, { title: "Held" }));
    const sending = slow.consider(input(night, { title: "Now", urgent: true }));
    await expect.poll(async () => (await slow.list()).length, { timeout: 10_000 }).toBe(1);
    let stopped = false;
    const stopping = slow.stop().then(() => (stopped = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stopped).toBe(false);
    release();
    await Promise.all([sending, stopping]);
    const reloaded = host(dir);
    expect((await reloaded.nudges.list()).map((matter) => matter.title)).toContain("Now");
  });

  test("wait when quiet hours were lengthened", async () => {
    const h = host(home());
    await h.nudges.consider(input(night));
    h.setQuiet({ start: "22:00", end: "10:00" });
    h.setNow(morning);
    await h.nudges.start();
    expect(h.shown).toHaveLength(0);
    h.setNow(new Date(2026, 11, 19, 10, 1));
    await h.nudges.sendDue();
    expect(h.shown).toHaveLength(1);
  });

  test("are tried again while the chat cannot show them, and dropped once it is gone", async () => {
    let broken = true;
    const h = host(home(), { fail: () => broken });
    await h.nudges.consider(input(night));
    h.setNow(morning);
    await h.nudges.start();
    broken = false;
    await expect.poll(() => h.shown.length, { timeout: 10_000 }).toBe(1);

    const gone = host(home(), { fail: () => true, gone: true });
    await gone.nudges.consider(input(night));
    gone.setNow(morning);
    await gone.nudges.start();
    expect((await gone.nudges.list())[0]?.state).toBe("dismissed");
  });

  test("do not send a dismissed matter, or one held by an older version", async () => {
    const dir = home();
    const h = host(dir);
    const held = await h.nudges.consider(input(night));
    if (held.status !== "held") throw new Error("expected a held nudge");
    const file = path.join(dir, "proactive-nudges", "matters.json");
    const saved = JSON.parse(await readFile(file, "utf8"));
    await h.nudges.dismiss("agent-1", held.matterId);
    h.setNow(morning);
    await h.nudges.start();
    expect(h.shown).toHaveLength(0);

    delete saved.matters[0].sendWhenDue;
    const old = home();
    await mkdir(path.join(old, "proactive-nudges"), { recursive: true });
    await writeFile(path.join(old, "proactive-nudges", "matters.json"), JSON.stringify(saved));
    const upgraded = host(old);
    upgraded.setNow(morning);
    await upgraded.nudges.start();
    expect(upgraded.shown).toHaveLength(0);
    expect(await upgraded.nudges.list()).toHaveLength(1);
  });
});

describe("Don't bring this up again", () => {
  test("holds the title and the evidence key for two weeks, then lifts", async () => {
    const start = new Date(2026, 11, 1, 12, 0);
    const h = setup(null, start);
    const first = await h.nudges.consider(input(start));
    const matterId = first.status === "delivered" ? first.matterId : "";
    expect(await h.nudges.dismiss("someone-else", matterId)).toBe(false);
    expect(await h.nudges.dismiss("agent-1", matterId)).toBe(true);

    const later = new Date(2026, 11, 10, 12, 0);
    h.setNow(later);
    const changed = { evidenceSummary: "Now overdue.", urgent: true };
    expect((await h.nudges.consider(input(later, changed))).status).toBe("dismissed");
    const reworded = { title: "Please approve the bill" };
    expect((await h.nudges.consider(input(later, reworded))).status).toBe("dismissed");
    expect(await h.nudges.mutedTitles("agent-1")).toEqual(["Invoice needs approval"]);
    expect(h.notifications).toHaveLength(1);

    const after = new Date(2026, 11, 16, 12, 0);
    h.setNow(after);
    expect((await h.nudges.consider(input(after))).status).toBe("delivered");
    expect(await h.nudges.mutedTitles("agent-1")).toEqual([]);
  });

  test("drops a held nudge, and survives a restart", async () => {
    const night = new Date(2026, 11, 18, 23, 0);
    const h = setup({ start: "22:00", end: "08:00" }, night);
    const held = await h.nudges.consider(input(night));
    await h.nudges.dismiss("agent-1", held.status === "held" ? held.matterId : "");
    h.setNow(new Date(2026, 11, 19, 9, 0));
    await h.nudges.sendDue();
    expect(h.notifications).toHaveLength(0);
    const again = new ProactiveNudges({
      home: h.home,
      appendNotification: async () => undefined,
      now: () => new Date(2026, 11, 19, 9, 0),
    });
    expect(await again.mutedTitles("agent-1")).toEqual(["Invoice needs approval"]);
  });

  test("records what a look said as a matter that can be muted", async () => {
    const h = setup();
    const rows: string[] = [];
    const nudges = new ProactiveNudges({
      home: h.home,
      appendNotification: async () => undefined,
      appendLookRow: async (_agentId, id) => void rows.push(id),
      now: () => new Date(2026, 11, 18, 12, 0),
    });
    await nudges.noteLook("agent-1", "Your flight moved.\nDetails follow.", "look:1:a");
    expect(rows).toHaveLength(1);
    expect(await nudges.dismiss("agent-1", rows[0]!)).toBe(true);
    expect(await nudges.mutedTitles("agent-1")).toEqual(["Your flight moved."]);
  });
});

describe("reactions and chatting", () => {
  const start = new Date(2026, 11, 18, 12, 0);
  const after = (ms: number) => new Date(start.getTime() + ms);
  const MINUTE = 60_000;
  const DAY = 24 * 60 * MINUTE;

  test("holds a nudge while the person chats and sends it when they stop", async () => {
    const h = setup(null, start);
    await h.nudges.personSpoke("agent-2", "working on something");
    await expect(h.nudges.consider(input(start))).resolves.toMatchObject({ status: "held" });
    await expect(
      h.nudges.consider(input(start, { title: "Deadline", urgent: true })),
    ).resolves.toMatchObject({ status: "delivered" });
    h.setNow(after(11 * MINUTE));
    await h.nudges.sendDue();
    expect(h.notifications).toHaveLength(2);
    expect(h.notifications[1]!.body).toContain("while you were chatting");
  });

  test("chatting holds a nudge for three hours at most", async () => {
    const h = setup(null, start);
    await h.nudges.personSpoke("agent-1", "hi");
    await h.nudges.consider(input(start));
    for (let minutes = 9; minutes <= 180; minutes += 9) {
      h.setNow(after(minutes * MINUTE));
      await h.nudges.personSpoke("agent-1", "still here");
      await h.nudges.sendDue();
    }
    expect(h.notifications).toHaveLength(1);
  });

  test("records a reaction and counts silence as ignored", async () => {
    const h = setup(null, start);
    for (let index = 0; index < 5; index += 1) {
      await h.nudges.consider(input(start, { title: `Matter ${index}`, evidenceKey: `k${index}` }));
    }
    await expect(h.nudges.reactions("agent-1")).resolves.toEqual([]);
    h.setNow(after(DAY + MINUTE));
    await expect(h.nudges.ignoring("agent-1")).resolves.toBe(true);
    await expect(h.nudges.react("agent-1", "used", "matter 3")).resolves.toBe(true);
    await expect(h.nudges.ignoring("agent-1")).resolves.toBe(false);
    await expect(h.nudges.reactions("agent-1")).resolves.toContainEqual({
      title: "Matter 3",
      reaction: "used",
    });
    await expect(h.nudges.react("agent-2", "used")).resolves.toBe(false);
  });

  test("a message days later leaves the nudge ignored", async () => {
    const h = setup(null, start);
    await h.nudges.consider(input(start));
    h.setNow(after(2 * DAY));
    await h.nudges.personSpoke("agent-1", "unrelated");
    await expect(h.nudges.reactions("agent-1")).resolves.toEqual([
      { title: "Invoice needs approval", reaction: "ignored" },
    ]);
  });
});

describe("ProactiveNudges with the second check", () => {
  const now = new Date(2026, 11, 18, 12, 0);

  test("a held nudge is shown with the reason, once, and waits for no answer", async () => {
    const h = setup(null, now);
    const seen: string[] = [];
    h.nudges.setCheck(async ({ message }) => {
      seen.push(message);
      return { status: "held", reason: "You muted invoices." };
    });
    await expect(h.nudges.consider(input(now))).resolves.toMatchObject({ status: "withheld" });
    expect(h.notifications[0]?.body).toContain("Held by the second model: You muted invoices.");
    await expect(h.nudges.consider(input(now))).resolves.toMatchObject({ status: "withheld" });
    expect(seen).toHaveLength(1);
    expect(h.notifications).toHaveLength(1);
    await expect(
      h.nudges.consider(input(now, { evidenceSummary: "A second invoice arrived." })),
    ).resolves.toMatchObject({ status: "withheld" });
    expect(seen).toHaveLength(2);
  });

  test("a check that fails sends the nudge marked as not checked", async () => {
    const h = setup(null, now);
    h.nudges.setCheck(async () => {
      throw new Error("down");
    });
    await expect(h.nudges.consider(input(now))).resolves.toMatchObject({ status: "delivered" });
    expect(h.notifications[0]?.body).toContain("Not checked by the second model.");
  });
});
