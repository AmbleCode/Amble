import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { ProactiveNudges } from "./service.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup(
  quietHours: { start: string; end: string } | null = null,
  now = new Date(2026, 11, 18, 12, 0),
) {
  const home = mkdtempSync(path.join(tmpdir(), "amble-nudges-"));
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
    await expect(
      h.nudges.consider(input(now, { evidenceSummary: "A second invoice arrived." })),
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
