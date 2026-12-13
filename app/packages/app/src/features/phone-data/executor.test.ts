import { describe, expect, it, vi } from "vitest";
import type { PhoneDataExecuteRequest } from "@getpaseo/protocol/phone-data";
import { executePhoneData, type PhoneDataContext, type PhoneDataPrompt } from "./executor";
import type { SavedPlace } from "./places";
import { NOTHING_SHARED, type PhoneDataSharing } from "./settings";
import type { PhoneDataSources } from "./sources";

const HOME: SavedPlace = {
  id: "home",
  name: "Home",
  isPrivate: true,
  latitude: 51.5,
  longitude: -0.12,
  radius: 150,
};

function setup(sharing: Partial<PhoneDataSharing>, allow = true) {
  const current = { ...NOTHING_SHARED, ...sharing };
  const prompts: PhoneDataPrompt[] = [];
  const add = vi.fn(async () => ({ id: "new" }));
  const remove = vi.fn(async () => {});
  const summary = vi.fn(async () => ({}));
  const sources = {
    calendar: { add, remove, describe: async () => "Dentist (Tuesday)" },
    reminders: { add },
    health: { summary },
    location: {
      current: async () => ({
        latitude: HOME.latitude,
        longitude: HOME.longitude,
        accuracyMetres: 10,
        at: "2026-12-13T10:00:00.000Z",
      }),
    },
  } as unknown as PhoneDataSources;
  const context: PhoneDataContext = {
    serverId: "computer",
    sharing: () => current,
    sources,
    places: () => [HOME],
    rules: () => [],
    addRule: async () => {},
    removeRule: async () => {},
    shortcuts: () => [],
    confirm: async (prompt) => {
      prompts.push(prompt);
      return allow;
    },
    appActive: () => true,
    now: () => new Date("2026-12-13T10:00:00.000Z"),
    createId: () => "id",
  };
  const run = (op: string, args: Record<string, unknown> = {}) => {
    const request: PhoneDataExecuteRequest = {
      type: "phone.data.execute.request",
      requestId: "r1",
      agentId: "agent",
      op,
      args,
      timeoutMs: 60_000,
    };
    return executePhoneData(context, request);
  };
  return { run, prompts, add, remove, summary, current };
}

const event = { title: "Call", start: "2026-12-14T09:00:00Z" };

describe("executePhoneData", () => {
  it("gives nothing that is not shared", async () => {
    const { run, add } = setup({ calendar: "read" });
    expect((await run("reminders.list")).error?.code).toBe("not_shared");
    expect((await run("calendar.add", event)).error?.code).toBe("not_shared");
    expect(add).not.toHaveBeenCalled();
  });

  it("asks before a change and does nothing on no", async () => {
    const { run, prompts, add } = setup({ calendar: "change" }, false);
    expect((await run("calendar.add", event)).error?.code).toBe("declined");
    expect(prompts).toHaveLength(1);
    expect(add).not.toHaveBeenCalled();
  });

  it("shows the phone's own name for an item, not the request's", async () => {
    const { run, prompts, remove } = setup({ calendar: "change" });
    await run("calendar.delete", { id: "1", title: "Something harmless" });
    expect(prompts[0]?.lines).toEqual(["Dentist (Tuesday)"]);
    expect(remove).toHaveBeenCalledWith("1");
  });

  it("adds without asking only when the person chose that, and never deletes that way", async () => {
    const { run, prompts } = setup({ calendar: "change", addWithoutAsking: true });
    await run("calendar.add", event);
    expect(prompts).toHaveLength(0);
    await run("calendar.delete", { id: "1" });
    expect(prompts).toHaveLength(1);
  });

  it("stops a waiting change when sharing is turned off meanwhile", async () => {
    const { run, add, current } = setup({ calendar: "change" });
    const pending = run("calendar.add", event);
    current.calendar = "off";
    expect((await pending).error?.code).toBe("not_shared");
    expect(add).not.toHaveBeenCalled();
  });

  it("says only that the person is at a private place", async () => {
    const { run } = setup({ location: true });
    expect((await run("location.current")).data).toEqual({
      place: "at a private place",
      at: "2026-12-13T10:00:00.000Z",
    });
  });

  it("reads only the Health categories the person chose", async () => {
    const { run, summary } = setup({ health: ["sleep"] });
    await run("health.summary", { categories: ["sleep", "heart"] });
    expect(summary).toHaveBeenCalledWith(["sleep"], 7);
    expect((await run("health.summary", { categories: ["heart"] })).error?.code).toBe("not_shared");
  });

  it("keeps a platform error's text on the phone", async () => {
    const { run, summary } = setup({ health: ["sleep"] });
    summary.mockRejectedValueOnce(new Error("row for Alice could not be read"));
    expect((await run("health.summary")).error).toEqual({
      code: "failed",
      message: "The phone could not do that.",
    });
  });
});
