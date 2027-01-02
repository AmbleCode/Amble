import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";
import { afterEach, describe, expect, test } from "vitest";
import {
  createProactiveLooks,
  currentSlot,
  lookPrompt,
  type ProactiveLooksPorts,
} from "./looks.js";
import { DEFAULT_PROACTIVITY_SETTINGS, type ProactivitySettings } from "./settings.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

function setup(over: Partial<ProactivitySettings> = {}, at = new Date(2026, 11, 23, 9, 0)) {
  const dir = createTempDirSync("amble-looks-", { cleanup: "manual" });
  dirs.push(dir);
  const sent: Array<{ agentId: string; prompt: string }> = [];
  const state = {
    now: at,
    busy: new Set<string>(),
    quiet: null as { start: string; end: string } | null,
    paused: false,
    bots: ["a", "b", "c", "d", "e"],
  };
  const ports: ProactiveLooksPorts = {
    readSettings: async () => ({ ...DEFAULT_PROACTIVITY_SETTINGS, ...over }),
    listBotIds: async () => state.bots,
    assertRuntimeRunning: async () => {
      if (state.paused) throw new Error("paused");
    },
    authorize: async () => true,
    canAdmitTurn: async (id) => !state.busy.has(id),
    audit: { startRun: async () => "run-1", failRun: async () => undefined },
    sendTurn: async (input) => void sent.push(input),
    quietHours: () => state.quiet,
    now: () => state.now,
    diagnostic: () => undefined,
  };
  return { looks: createProactiveLooks(ports, { directory: dir }), sent, state, dir, ports };
}

describe("proactive looks", () => {
  test("windows", () => {
    expect(currentSlot(new Date(2026, 11, 23, 7))).toBeNull();
    expect(currentSlot(new Date(2026, 11, 23, 9))).toBe("morning");
    expect(currentSlot(new Date(2026, 11, 23, 14))).toBe("afternoon");
    expect(currentSlot(new Date(2026, 11, 23, 19))).toBe("evening");
  });

  test("a daily limit ends the day's looks across all Bots", async () => {
    const { looks, sent, state } = setup({ dailyLookLimit: 2 });
    expect(await looks.tick()).toBe(2);
    expect(await looks.tick()).toBe(0);
    state.now = new Date(2026, 11, 24, 9, 0);
    expect(await looks.tick()).toBe(2);
    expect(sent).toHaveLength(4);
  });

  test("wakes a few Bots per pass and each Bot once per slot", async () => {
    const { looks, sent } = setup();
    expect(await looks.tick()).toBe(3);
    expect(await looks.tick()).toBe(2);
    expect(await looks.tick()).toBe(0);
    expect(sent.map((s) => s.agentId)).toEqual(["a", "b", "c", "d", "e"]);
    expect(sent[0]!.prompt).toBe(lookPrompt("morning"));
  });

  test("holds looks during quiet hours and resumes after them", async () => {
    const { looks, sent, state } = setup({ lookEvery: "15m" }, new Date(2026, 11, 23, 23, 0));
    state.quiet = { start: "22:00", end: "07:00" };
    expect(await looks.tick()).toBe(0);
    expect(sent).toEqual([]);
    state.now = new Date(2026, 11, 24, 7, 0);
    expect(await looks.tick()).toBe(3);
  });

  test("does nothing when off, outside the chosen slots, quiet, paused or busy", async () => {
    expect(await setup({ enabled: false }).looks.tick()).toBe(0);
    expect(await setup({ lookTimes: ["evening"] }).looks.tick()).toBe(0);
    expect(await setup({}, new Date(2026, 11, 23, 3)).looks.tick()).toBe(0);
    const quiet = setup();
    quiet.state.quiet = { start: "08:00", end: "10:00" };
    expect(await quiet.looks.tick()).toBe(0);
    const paused = setup();
    paused.state.paused = true;
    expect(await paused.looks.tick()).toBe(0);
    const busy = setup();
    busy.state.busy = new Set(["a", "b", "c", "d"]);
    expect(await busy.looks.tick()).toBe(1);
  });

  test("a new slot or day looks again", async () => {
    const { looks, sent, state } = setup({ lookTimes: ["morning", "evening"] });
    state.bots = ["a"];
    await looks.tick();
    state.now = new Date(2026, 11, 23, 19);
    await looks.tick();
    state.now = new Date(2026, 11, 24, 9);
    await looks.tick();
    expect(sent).toHaveLength(3);
  });

  test("remembers across a restart", async () => {
    const first = setup();
    first.state.bots = ["a"];
    await first.looks.tick();
    const again = createProactiveLooks(first.ports, { directory: first.dir });
    expect(await again.tick()).toBe(0);
  });

  test("a repeating schedule looks at any hour, then waits its interval", async () => {
    const { looks, sent, state } = setup({ lookEvery: "hourly" }, new Date(2026, 11, 23, 3, 0));
    state.bots = ["a"];
    expect(await looks.tick()).toBe(1);
    expect(sent[0]!.prompt).toBe(lookPrompt("scheduled"));
    state.now = new Date(2026, 11, 23, 3, 30);
    expect(await looks.tick()).toBe(0);
    state.now = new Date(2026, 11, 23, 4, 0);
    expect(await looks.tick()).toBe(1);
  });

  test("a repeating schedule replaces the times of day, and still honours the off switch", async () => {
    const both = setup({ lookEvery: "daily", lookTimes: ["evening"] });
    both.state.bots = ["a"];
    expect(await both.looks.tick()).toBe(1);
    expect(await setup({ lookEvery: "30m", enabled: false }).looks.tick()).toBe(0);
  });

  test("an empty look ends without a reply", () => {
    expect(lookPrompt("morning")).toContain("end your turn without writing anything");
    expect(lookPrompt("morning")).not.toContain("Nothing new");
  });
});

describe("skipping quiet looks", () => {
  function quietSetup(over: Partial<ProactivitySettings> = {}) {
    const base = setup({ lookEvery: "15m", ...over });
    base.state.bots = ["a"];
    const seen = { activityAt: new Date(2026, 11, 23, 8, 0).getTime(), outside: false };
    base.ports.lastActivityAt = () => seen.activityAt;
    base.ports.hasOutsideSources = async () => seen.outside;
    const at = async (hour: number, minute = 0) => {
      base.state.now = new Date(2026, 11, 23, hour, minute);
      return base.looks.tick();
    };
    return { ...base, seen, at };
  }

  test("looks first, then only after something happens or three hours", async () => {
    const h = quietSetup();
    expect(await h.at(9)).toBe(1);
    expect(await h.at(9, 30)).toBe(0);
    h.seen.activityAt = new Date(2026, 11, 23, 9, 40).getTime();
    expect(await h.at(9, 50)).toBe(1);
    expect(await h.at(12, 40)).toBe(0);
    expect(await h.at(12, 50)).toBe(1);
  });

  test("never skips a Bot with apps or a browser, or when switched off", async () => {
    const apps = quietSetup();
    apps.seen.outside = true;
    await apps.at(9);
    expect(await apps.at(9, 30)).toBe(1);
    const unknown = quietSetup();
    unknown.ports.hasOutsideSources = async () => {
      throw new Error("unreadable");
    };
    await unknown.at(9);
    expect(await unknown.at(9, 30)).toBe(1);
    const off = quietSetup({ skipQuietLooks: false });
    await off.at(9);
    expect(await off.at(9, 30)).toBe(1);
  });

  test("a changed setting or a new day looks again", async () => {
    const settings: Partial<ProactivitySettings> = { lookEvery: "15m" };
    const h = quietSetup(settings);
    h.ports.readSettings = async () => ({ ...DEFAULT_PROACTIVITY_SETTINGS, ...settings });
    await h.at(9);
    settings.style = "short";
    expect(await h.at(9, 30)).toBe(1);
    h.state.now = new Date(2026, 11, 24, 0, 5);
    expect(await h.looks.tick()).toBe(1);
  });

  test("tells the look what was muted", async () => {
    const h = quietSetup();
    h.ports.mutedTopics = async () => ["Old invoice"];
    await h.at(9);
    expect(h.sent[0]!.prompt).toBe(lookPrompt("scheduled", ["Old invoice"]));
  });
});

describe("ignored notes and chatting", () => {
  test("a Bot whose notes are ignored looks once a day and is told why", async () => {
    const { looks, sent, state, ports } = setup({ lookEvery: "hourly" });
    state.bots = ["a"];
    const reactions = [{ title: "Old invoice", reaction: "ignored" }];
    ports.reactions = async () => reactions;
    ports.ignored = async () => true;
    expect(await looks.tick()).toBe(1);
    expect(sent[0]!.prompt).toBe(lookPrompt("scheduled", [], reactions));
    state.now = new Date(2026, 11, 23, 12);
    expect(await looks.tick()).toBe(0);
    state.now = new Date(2026, 11, 24, 9);
    expect(await looks.tick()).toBe(1);
  });

  test("a look waits while the person chats, for three hours at most", async () => {
    const { looks, state, ports } = setup({ lookEvery: "hourly" });
    state.bots = ["a"];
    ports.personChatting = () => true;
    expect(await looks.tick()).toBe(0);
    state.now = new Date(2026, 11, 23, 12, 0);
    expect(await looks.tick()).toBe(1);
  });

  test("a time-of-day look is not lost when chatting lasts to the end of its window", async () => {
    const { looks, state, ports } = setup({}, new Date(2026, 11, 23, 11, 30));
    state.bots = ["a"];
    ports.personChatting = () => true;
    expect(await looks.tick()).toBe(0);
    state.now = new Date(2026, 11, 23, 11, 55);
    expect(await looks.tick()).toBe(1);
  });
});
