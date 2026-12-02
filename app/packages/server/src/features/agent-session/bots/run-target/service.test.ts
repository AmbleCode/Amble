import { describe, expect, test, vi } from "vitest";
import { createBotRunTargetService } from "./service.js";
import type { BotRunTargetWakeInput } from "./contracts.js";

const AGENT_ID = "11111111-1111-4111-8111-111111111111";
const schedule = {
  id: "schedule-1",
  name: "Inbox check",
  target: { type: "agent" as const, agentId: AGENT_ID },
};

describe("bot run target", () => {
  test("absent and local placements keep the local path", async () => {
    const service = createBotRunTargetService();
    await expect(service.decide({ schedule, dueAt: "2026-11-25T09:00:00.000Z" })).resolves.toEqual({
      kind: "local",
    });
    expect(service.normalize(undefined)).toEqual({ type: "local" });
    expect(service.normalize({ type: "local" })).toEqual({ type: "local" });
  });

  test("advertises Cloud only when a wake path or Cloud host can run it", () => {
    expect(createBotRunTargetService().cloudRunAvailable).toBe(false);
    expect(createBotRunTargetService({ isCloudHost: true }).cloudRunAvailable).toBe(true);
    expect(
      createBotRunTargetService({ waker: { requestWake: async () => "started" } })
        .cloudRunAvailable,
    ).toBe(true);
  });

  test("a saved Cloud choice without a wake path is skipped, never run locally", async () => {
    const service = createBotRunTargetService();
    const decision = await service.decide({
      schedule: { ...schedule, runOn: { type: "cloud" } },
      dueAt: "2026-11-25T09:00:00.000Z",
    });
    expect(decision).toMatchObject({ kind: "skipped", code: "unavailable" });
  });

  test("rejects an unknown placement instead of guessing", () => {
    const service = createBotRunTargetService();
    expect(() => service.normalize({ type: "somewhere" })).toThrow("BOT_RUN_TARGET_INVALID");
    expect(() =>
      service.validate({
        target: { type: "new-agent", config: { provider: "claude", cwd: "/tmp" } },
        runOn: { type: "cloud" },
      }),
    ).toThrow("BOT_RUN_TARGET_INVALID");
  });

  test("a Cloud host runs a Cloud placement here", async () => {
    const requestWake = vi.fn();
    const service = createBotRunTargetService({ isCloudHost: true, waker: { requestWake } });
    await expect(
      service.decide({
        schedule: { ...schedule, runOn: { type: "cloud" } },
        dueAt: "2026-11-25T09:00:00.000Z",
      }),
    ).resolves.toEqual({ kind: "local" });
    expect(requestWake).not.toHaveBeenCalled();
  });

  test("a pending approval parks the wake without starting a computer", async () => {
    const requestWake = vi.fn();
    const service = createBotRunTargetService({
      waker: { requestWake },
      approvals: { hasPending: async () => true },
    });
    const decision = await service.decide({
      schedule: { ...schedule, runOn: { type: "cloud" } },
      dueAt: "2026-11-25T09:00:00.000Z",
    });
    expect(decision.kind).toBe("skipped");
    if (decision.kind !== "skipped") return;
    expect(decision.code).toBe("parked");
    expect(decision.message).toContain("parked");
    expect(requestWake).not.toHaveBeenCalled();
  });

  test("an unavailable control path skips with a bounded notice", async () => {
    const notice = vi.fn(async () => {});
    const service = createBotRunTargetService({ notify: { notice } });
    const saved = { ...schedule, name: "x".repeat(400), runOn: { type: "cloud" as const } };
    const decision = await service.decide({ schedule: saved, dueAt: "2026-11-25T09:00:00.000Z" });
    expect(decision).toMatchObject({ kind: "skipped", code: "unavailable" });
    await service.notify({ schedule: saved, decision, scheduledFor: "2026-11-25T09:00:00.000Z" });
    expect(notice).toHaveBeenCalledOnce();
    const sent = notice.mock.calls[0]![0] as { message: string };
    expect(sent.message.length).toBeLessThanOrEqual(320);
    expect(sent.message).toContain("BOT_RUN_TARGET_SKIPPED:unavailable");
  });

  test.each([
    ["offline", "offline"],
    ["unavailable", "unavailable"],
    ["refused", "refused"],
  ] as const)("a %s wake result skips and says so", async (result, code) => {
    const requestWake = vi.fn(async (_input: BotRunTargetWakeInput) => result);
    const service = createBotRunTargetService({ waker: { requestWake } });
    const decision = await service.decide({
      schedule: { ...schedule, runOn: { type: "cloud" } },
      dueAt: "2026-11-25T09:00:00.000Z",
    });
    expect(decision).toMatchObject({ kind: "skipped", code });
    expect(requestWake).toHaveBeenCalledWith({
      scheduleId: "schedule-1",
      agentId: AGENT_ID,
      dueAt: "2026-11-25T09:00:00.000Z",
    });
  });

  test("a started wake reports Cloud placement", async () => {
    const service = createBotRunTargetService({
      waker: { requestWake: async () => "started" },
    });
    await expect(
      service.decide({
        schedule: { ...schedule, runOn: { type: "cloud" } },
        dueAt: "2026-11-25T09:00:00.000Z",
      }),
    ).resolves.toEqual({ kind: "cloud" });
  });

  test("a throwing control path is unavailable, never a local fallback", async () => {
    const service = createBotRunTargetService({
      waker: {
        requestWake: async () => {
          throw new Error("control offline");
        },
      },
    });
    const decision = await service.decide({
      schedule: { ...schedule, runOn: { type: "cloud" } },
      dueAt: "2026-11-25T09:00:00.000Z",
    });
    expect(decision).toMatchObject({ kind: "skipped", code: "unavailable" });
  });
});
