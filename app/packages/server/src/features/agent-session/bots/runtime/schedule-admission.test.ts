import { expect, test, vi } from "vitest";
import { createBotsScheduleAdmission } from "./schedule-admission.js";
import { BotsRuntimeService } from "./service.js";
import type { BotsRuntimeState } from "./contracts.js";

function fixture(usageHold?: { isHeld(agentId: string): boolean }) {
  const runtime = {
    isSongAgent: vi.fn(async () => true),
    assertAgentAllowed: vi.fn(async () => {}),
  };
  const isBusy = vi.fn(() => false);
  return { runtime, isBusy, admit: createBotsScheduleAdmission({ runtime, isBusy, usageHold }) };
}

test("ordinary schedules retain their existing admission", async () => {
  const f = fixture();
  f.runtime.isSongAgent.mockResolvedValue(false);
  f.isBusy.mockReturnValue(true);
  expect(await f.admit("ordinary")).toBe("ordinary");
  expect(f.runtime.assertAgentAllowed).not.toHaveBeenCalled();
  expect(f.isBusy).not.toHaveBeenCalled();
});

test("Music background wakes defer active work and pending input without dispatch", async () => {
  const f = fixture();
  f.isBusy.mockReturnValue(true);
  expect(await f.admit("song")).toBe("defer");
  f.isBusy.mockReturnValue(false);
  expect(await f.admit("song")).toBe("run");
});

test("pause defers and unavailable authority fails closed", async () => {
  const f = fixture();
  f.runtime.assertAgentAllowed.mockRejectedValueOnce(new Error("SONG_RUNTIME_PAUSED"));
  expect(await f.admit("song")).toBe("defer");
  expect(f.isBusy).not.toHaveBeenCalled();
  f.runtime.assertAgentAllowed.mockRejectedValueOnce(new Error("SONG_RUNTIME_UNAVAILABLE"));
  await expect(f.admit("song")).rejects.toThrow("SONG_RUNTIME_UNAVAILABLE");
});

test("a provider usage hold defers Music wakes only, then admits them once it lifts", async () => {
  let held = true;
  const f = fixture({ isHeld: (id) => held && id === "song" });
  expect(await f.admit("song")).toBe("defer");
  // Ordinary agents never reach the Song hold.
  f.runtime.isSongAgent.mockResolvedValueOnce(false);
  expect(await f.admit("song")).toBe("ordinary");
  held = false;
  expect(await f.admit("song")).toBe("run");
});

test("a foreground request arriving during the pause lookup still defers the wake", async () => {
  const f = fixture();
  f.runtime.assertAgentAllowed.mockImplementationOnce(async () => {
    f.isBusy.mockReturnValue(true);
  });
  expect(await f.admit("song")).toBe("defer");
});

test("a plain conversation becomes a protected Music schedule after durable enrollment", async () => {
  let stored: BotsRuntimeState | null = null;
  const ports = {
    persistence: {
      load: async () => structuredClone(stored),
      loadFence: async () => null,
      save: async (_owner: string, state: BotsRuntimeState) => {
        stored = structuredClone(state);
      },
      fence: async () => {},
    },
    isSongAgent: async () => false,
  };
  let busy = true;
  const runtime = new BotsRuntimeService(ports);
  const admit = createBotsScheduleAdmission({ runtime, isBusy: () => busy });
  expect(await admit("plain-agent")).toBe("ordinary");
  await runtime.execute(
    {
      ownerId: "owner",
      actor: "owner",
      authorize: async () => true,
      authorizeAgent: async (id) => id === "plain-agent",
    },
    { action: "enroll_agent", agentId: "plain-agent", dotId: "dot" },
  );
  expect(await admit("plain-agent")).toBe("defer");
  const restarted = createBotsScheduleAdmission({
    runtime: new BotsRuntimeService(ports),
    isBusy: () => busy,
  });
  expect(await restarted("plain-agent")).toBe("defer");
  busy = false;
  expect(await restarted("plain-agent")).toBe("run");
  expect(await restarted("other-agent")).toBe("ordinary");
});
