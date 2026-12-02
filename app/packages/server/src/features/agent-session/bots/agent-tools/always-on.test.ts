import { expect, test, vi } from "vitest";
import { ALWAYS_ON_OPT_OUT_LABEL, ensureAlwaysOn, type AlwaysOnPorts } from "./always-on.js";
import { BotsAgentSetupService, defaultAlwaysOnSchedule } from "./setup.js";

interface Stored {
  target: { type: string; agentId?: string };
}
function world() {
  const schedules: Stored[] = [];
  const ports: AlwaysOnPorts = {
    listSchedules: vi.fn(async () => schedules),
    createSchedule: vi.fn(async (agentId) => {
      schedules.push({ target: { type: "agent", agentId } });
      return `s-${schedules.length}`;
    }),
    log: vi.fn(),
  };
  return { schedules, ports };
}
const base = { agentId: "bot", dotId: "dot-1", name: "Researcher" };

test("UI-style creation gets exactly one default schedule, even when admitted again", async () => {
  const w = world();
  expect(await ensureAlwaysOn({ ...base, ports: w.ports })).toBe("scheduled");
  expect(w.ports.createSchedule).toHaveBeenCalledWith(
    "bot",
    defaultAlwaysOnSchedule("dot-1"),
    "Bots: Researcher",
  );
  expect(await ensureAlwaysOn({ ...base, ports: w.ports })).toBe("already-scheduled");
  expect(w.schedules).toHaveLength(1);
});

test("an agent that already has a schedule gets none, including create_bot bots", async () => {
  const w = world();
  const persistence = {
    load: vi.fn(async () => null),
    save: vi.fn(async () => {}),
  };
  await new BotsAgentSetupService(persistence).create(
    "parent",
    { requestId: "r1", title: "T", instructions: "i", initialPrompt: "p" },
    {
      authorize: async () => true,
      assertRuntimeReady: async () => {},
      launch: async (_i, _d, onCreated) => onCreated({ agentId: "bot", workspaceId: "w" }),
      enroll: async () => {},
      publish: async () => {},
      schedule: (agentId) => w.ports.createSchedule(agentId, defaultAlwaysOnSchedule("x"), "n"),
    },
  );
  expect(await ensureAlwaysOn({ ...base, ports: w.ports })).toBe("already-scheduled");
  expect(w.schedules).toHaveLength(1);
});

test("an opted-out bot gets no schedule", async () => {
  const w = world();
  const outcome = await ensureAlwaysOn({
    ...base,
    labels: { [ALWAYS_ON_OPT_OUT_LABEL]: "false" },
    ports: w.ports,
  });
  expect(outcome).toBe("opted-out");
  expect(w.schedules).toHaveLength(0);
});

test("a reached cap or a failing scheduler never throws and adds no schedule", async () => {
  const w = world();
  w.ports.createSchedule = vi.fn(async () => {
    throw Object.assign(new Error("cap"), { code: "SCHEDULE_GUARD_ENABLED_CAP_REACHED" });
  });
  expect(await ensureAlwaysOn({ ...base, ports: w.ports })).toBe("cap-reached");
  w.ports.createSchedule = vi.fn(async () => {
    throw new Error("store down");
  });
  expect(await ensureAlwaysOn({ ...base, ports: w.ports })).toBe("failed");
  w.ports.listSchedules = vi.fn(async () => {
    throw new Error("list down");
  });
  expect(await ensureAlwaysOn({ ...base, ports: w.ports })).toBe("failed");
  expect(w.schedules).toHaveLength(0);
});
