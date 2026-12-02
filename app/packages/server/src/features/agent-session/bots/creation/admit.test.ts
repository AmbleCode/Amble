/**
 * What connects a new Bot chat before its first prompt: the order (a schedule only once the chat is
 * fully connected) and the run schedule the Owner chose, created exactly or not at all.
 */
import { describe, expect, test, vi } from "vitest";
import type { SongCreationIntent, SongRunSchedule } from "@getpaseo/protocol/song-creation";
import { applyChatRunSchedule, defaultAlwaysOnSchedule } from "../agent-tools/index.js";
import { createBotsCreationAdmit, type BotsCreationAdmitPorts } from "./index.js";

const target = { agentId: "agent-one", workspaceId: "workspace-one", dotId: "dot-one" };
const intent: SongCreationIntent = {
  draftId: "draft-one",
  dotId: "dot-one",
  spaceIds: ["space-one"],
  defaultSpaceId: "space-one",
  pageMode: "read",
  managedConnections: true,
  policy: { research: false, memory: false, learning: false, skillDelivery: false },
};
const access = { ownerId: "owner", actor: "owner" } as never;

function admission(failAt?: "bind" | "connect") {
  const events: string[] = [];
  const step = async (name: string) => {
    events.push(name);
    if (name === failAt) throw new Error(`failed at ${name}`);
  };
  const schedule = vi.fn(async (..._args: unknown[]) => step("schedule"));
  const admit = createBotsCreationAdmit({
    runtime: {
      enrollAgent: async () => step("enroll"),
      assertAgentAllowed: async () => step("allowed"),
    },
    bind: async () => {
      await step("bind");
      return { binding: { revision: 3 } };
    },
    connections: { enrollManagedAgent: async () => step("connect") },
    schedule,
  } as unknown as BotsCreationAdmitPorts);
  return { events, schedule, admit };
}

describe("connecting a new Bot chat", () => {
  test("schedules the chat only after every other step, with the chosen schedule", async () => {
    const f = admission();
    await f.admit(access, target, { ...intent, runSchedule: { type: "off" } });
    expect(f.events).toEqual(["enroll", "allowed", "bind", "connect", "schedule"]);
    expect(f.schedule).toHaveBeenCalledWith("agent-one", "dot-one", { type: "off" });
  });

  test.each(["bind", "connect"] as const)("creates no schedule when %s fails", async (failAt) => {
    const f = admission(failAt);
    await expect(f.admit(access, target, intent)).rejects.toThrow(`failed at ${failAt}`);
    expect(f.schedule).not.toHaveBeenCalled();
  });
});

function scheduling(failure?: Error) {
  const createOrReplace = vi.fn(async (_input: unknown) => {
    if (failure) throw failure;
    return { id: "schedule-one" };
  });
  const setLabels = vi.fn(async (_agentId: string, _labels: Record<string, string>) => {});
  const apply = (
    choice: SongRunSchedule | undefined,
    saved?: (dotId: string) => Promise<SongRunSchedule | undefined>,
  ) =>
    applyChatRunSchedule({
      agentId: "agent-one",
      dotId: "dot-one",
      choice,
      saved,
      getAgent: () => ({ config: { title: "Researcher" } }),
      scheduleService: { list: async () => [], createOrReplace },
      setLabels,
      log: () => {},
    });
  return { createOrReplace, setLabels, apply };
}

const capReached = Object.assign(new Error("too many"), {
  code: "SCHEDULE_GUARD_ENABLED_CAP_REACHED",
});

describe("the run schedule of a new Bot chat", () => {
  test("hourly creates the Bot's hourly schedule", async () => {
    const f = scheduling();
    await f.apply({ type: "hourly" });
    expect(f.createOrReplace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Bots: Researcher",
        cadence: { type: "cron", expression: defaultAlwaysOnSchedule("dot-one").cron },
        target: { type: "agent", agentId: "agent-one" },
        runOnCreate: false,
      }),
    );
  });

  test("a custom schedule keeps its exact expression and time zone", async () => {
    const f = scheduling();
    await f.apply({ type: "cron", expression: "30 7 * * 1-5", timezone: "Europe/Kyiv" });
    expect(f.createOrReplace.mock.calls[0]?.[0]).toMatchObject({
      cadence: { type: "cron", expression: "30 7 * * 1-5", timezone: "Europe/Kyiv" },
    });
  });

  test("off creates nothing and marks the chat so none is added later", async () => {
    const f = scheduling();
    await f.apply({ type: "off" });
    expect(f.createOrReplace).not.toHaveBeenCalled();
    expect(f.setLabels).toHaveBeenCalledWith("agent-one", { "lyre.song.always-on": "false" });
  });

  test.each([
    [capReached, "SONG_AGENT_ALWAYS_ON_CAP_REACHED"],
    [new Error("below the floor"), "SONG_AGENT_SCHEDULE_INVALID"],
  ])("a chosen schedule that cannot be created stops the chat (%#)", async (failure, code) => {
    await expect(scheduling(failure).apply({ type: "hourly" })).rejects.toThrow(code);
  });

  test("an older app that sends no choice keeps the hourly default and still starts", async () => {
    const f = scheduling(capReached);
    await expect(f.apply(undefined)).resolves.toBeUndefined();
    expect(f.createOrReplace).toHaveBeenCalledOnce();
  });

  test("a request that sends no choice follows the one saved for the Bot", async () => {
    const f = scheduling();
    await f.apply(undefined, async () => ({ type: "off" }));
    expect(f.createOrReplace).not.toHaveBeenCalled();
  });

  test("a saved choice that cannot be read stops the chat instead of running hourly", async () => {
    const f = scheduling();
    await expect(
      f.apply(undefined, async () => {
        throw new Error("SONG_RUN_SCHEDULE_UNAVAILABLE");
      }),
    ).rejects.toThrow("SONG_RUN_SCHEDULE_UNAVAILABLE");
    expect(f.createOrReplace).not.toHaveBeenCalled();
  });
});
