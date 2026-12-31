import { describe, expect, it } from "vitest";
import { addDot } from "../actions";
import { emptyDotsData } from "../model";
import { botAdditions, withBotAdditions } from "./additions";
import { findBookmark, toggleBookmark } from "./bookmarks";
import { addBotFileExtras, addFromBotFile, parseBotFile, teamFile } from "./bot-file";
import { instructionsChangedSince } from "./drift";
import { HISTORY_COALESCE_MS, recordVersion, restoreVersion } from "./history";
import { expandLearnCommand, withLearnCommand } from "./learn-command";
import { emptyBotExtras, type BotExtras, type Playbook } from "./model";
import { parseTriggers, renderPlaybooks, selectPlaybooks } from "./playbooks";
import { numberedName, savePreset } from "./presets";
import { createBotExtrasStore } from "./store";

const playbook: Playbook = {
  id: "p1",
  name: "Invoices",
  triggers: ["invoice", "expense report"],
  steps: "Check the total.",
};

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => void values.set(key, value),
    removeItem: async (key: string) => void values.delete(key),
  };
}

const bots = () => {
  const data = addDot(emptyDotsData(), "a", { name: "Scout", instructions: "Find things." });
  return { ...data, projects: [{ id: "t", name: "Ops", spaceId: null, dotIds: ["a"] }] };
};

describe("playbooks", () => {
  it("chooses a playbook whose trigger is a whole word or phrase of the message", () => {
    expect(selectPlaybooks("Please file this Invoice.", [playbook])).toEqual([playbook]);
    expect(selectPlaybooks("an expense-report for May", [playbook])).toEqual([playbook]);
    expect(selectPlaybooks("invoices are boring", [playbook])).toEqual([]);
    expect(selectPlaybooks("invoice", [{ ...playbook, steps: "  " }])).toEqual([]);
    expect(renderPlaybooks([])).toBe("");
    expect(renderPlaybooks([playbook])).toContain("don't grant tools or permissions");
    expect(parseTriggers("a, b,\na,  ")).toEqual(["a", "b"]);
  });

  it("adds team instructions and playbooks once per draft, even if asked again", async () => {
    const store = createBotExtrasStore(memoryStorage(), "extras");
    await store.change((current) => ({
      ...current,
      playbooks: { a: [playbook] },
      teamInstructions: { t: "Be brief." },
    }));
    const input = { instructions: "Base", data: bots(), dotId: "a", draftId: "d" };
    const first = await withBotAdditions(store, { ...input, message: "an invoice" });
    expect(first).toContain("Be brief.");
    expect(first).toContain("Check the total.");
    expect(await withBotAdditions(store, { ...input, message: "something else" })).toBe(first);
    expect(botAdditions(emptyBotExtras(), bots(), "a", "invoice")).toBe("");
  });

  it("never writes over a saved document it cannot read", async () => {
    const storage = memoryStorage({ extras: '{"from":"a newer version"}' });
    const store = createBotExtrasStore(storage, "extras");
    await expect(store.change((current) => current)).rejects.toThrow("BOT_EXTRAS_UNREADABLE");
    expect(storage.values.get("extras")).toBe('{"from":"a newer version"}');
  });
});

describe("earlier versions", () => {
  const dot = bots().dots[0]!;

  it("keeps the replaced words, folding quick edits into one step", () => {
    const edited = { ...dot, instructions: "Find better things." };
    const once = recordVersion(emptyBotExtras(), dot, edited, 1000);
    expect(once.history.a).toEqual([{ at: 1000, name: "Scout", instructions: "Find things." }]);
    const again = recordVersion(once, edited, { ...dot, instructions: "x" }, 2000);
    expect(again).toBe(once);
    const later = recordVersion(once, edited, dot, 1000 + HISTORY_COALESCE_MS);
    expect(later.history.a).toHaveLength(2);
    expect(recordVersion(once, dot, { ...dot, mascot: "x" }, 9)).toBe(once);
  });

  it("restores only the words", () => {
    const current = { ...dot, identity: "Researcher", spaceId: "s", instructions: "new" };
    expect(restoreVersion(current, { at: 1, name: "Old", instructions: "old" })).toEqual({
      ...dot,
      name: "Old",
      instructions: "old",
      spaceId: "s",
    });
  });

  it("notices instructions changed after a chat started", () => {
    const extras: BotExtras = {
      ...emptyBotExtras(),
      history: { a: [{ at: 50, name: "Scout", instructions: "Find things." }] },
    };
    const chat = { createdAt: 10, agentId: "agent" };
    expect(instructionsChangedSince(extras, { id: "a", instructions: "new" }, chat)).toBe(true);
    expect(instructionsChangedSince(extras, dot, chat)).toBe(false);
    expect(
      instructionsChangedSince(
        extras,
        { id: "a", instructions: "new" },
        { ...chat, createdAt: 60 },
      ),
    ).toBe(false);
  });
});

describe("presets and files", () => {
  it("numbers a name that is taken", () => {
    expect(numberedName("Inbox", new Set(["Inbox", "Inbox 2"]))).toBe("Inbox 3");
  });

  it("saves a preset without access, model or computer, replacing one of the same name", () => {
    const dot = {
      ...bots().dots[0]!,
      spaceId: "s",
      modelBinding: { serverId: "h", provider: "p", model: "m" },
    };
    const once = savePreset(emptyBotExtras(), dot, "one");
    const twice = savePreset(once, dot, "two");
    expect(twice.presets).toEqual([
      { id: "two", name: "Scout", instructions: "Find things.", playbooks: [] },
    ]);
  });

  it("round-trips a team as words and playbooks only, without secrets", () => {
    const extras: BotExtras = {
      ...emptyBotExtras(),
      playbooks: { a: [playbook] },
      teamInstructions: { t: "password: hunter2hunter2" },
    };
    const text = teamFile(bots(), extras, "t")!;
    expect(text).not.toContain("hunter2");
    const file = parseBotFile(text)!;
    let next = 0;
    const added = addFromBotFile(bots(), file, () => `n${next++}`);
    expect(added.data.dots.map((entry) => entry.name)).toEqual(["Scout", "Scout 2"]);
    expect(added.data.projects?.at(-1)?.dotIds).toEqual(["n0"]);
    const copied = addBotFileExtras(extras, file, added);
    expect(copied.playbooks.n0).toEqual([playbook]);
    expect(copied.teamInstructions[added.projectId!]).toContain("[redacted]");
  });

  it("creates from a Bot file without granting what the file lists", () => {
    const file = parseBotFile(
      JSON.stringify({
        schema: "amble.bot-package/2",
        bot: { name: "Clerk", instructions: "File things." },
        schedules: [{ name: "Daily", cron: "0 9 * * *" }],
        toolSettings: {
          policy: { research: true, memory: true, connectedApps: true, learning: true },
          connections: [{ provider: "mail" }],
        },
      }),
    )!;
    expect(file.left).toEqual({ schedules: 1, skills: 0, connections: 1, memories: 0 });
    const added = addFromBotFile(emptyDotsData(), file, () => "new");
    expect(added.data.dots[0]).toEqual({
      id: "new",
      name: "Clerk",
      instructions: "File things.",
      spaceId: null,
    });
    expect(parseBotFile("{}")).toBeNull();
    expect(parseBotFile("not json")).toBeNull();
  });
});

describe("saved messages and /learn", () => {
  it("saves an excerpt and removes it when saved again", () => {
    const bookmark = {
      id: "b",
      botId: "a",
      serverId: "h",
      agentId: "g",
      messageId: "m",
      role: "bot" as const,
      text: "x".repeat(900),
      at: 1,
    };
    const saved = toggleBookmark(emptyBotExtras(), bookmark);
    expect(findBookmark(saved, bookmark)?.text).toHaveLength(600);
    expect(toggleBookmark(saved, bookmark).bookmarks).toEqual([]);
  });

  it("turns /learn into a request to propose, and leaves other text alone", () => {
    expect(expandLearnCommand("/learn the export")).toContain("Focus on: the export");
    expect(expandLearnCommand("/learn")).toContain("Do not save, install or run it yourself.");
    expect(expandLearnCommand("/learning")).toBeNull();
    const provider = [{ name: "learn", description: "Provider's", argumentHint: "" }];
    expect(withLearnCommand(provider, "Amble's")).toBe(provider);
    expect(withLearnCommand([], "Amble's")).toHaveLength(1);
  });
});
