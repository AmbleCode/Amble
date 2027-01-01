import { describe, expect, it } from "vitest";
import type { BotsRequest, BotsResult } from "@getpaseo/protocol/bots";
import { createBotExtrasStore } from "../store";
import { emptyBotExtras, type BotExtras, type Playbook } from "../model";
import { syncExtrasOnce, type ExtrasSyncPorts } from "./controller";

function memory() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => void values.set(key, value),
    removeItem: async (key: string) => void values.delete(key),
  };
}

/** A computer that keeps extras the way the host does. */
function computer() {
  const host = { generation: 0, items: {} as Record<string, unknown> };
  const request = async (input: BotsRequest): Promise<BotsResult> => {
    if (input.action === "extras") return { type: "extras", ...structuredClone(host) };
    if (input.action !== "save_extras") throw new Error("unexpected");
    if (input.expectedGeneration !== host.generation)
      return { type: "conflict", generation: host.generation };
    for (const [key, value] of Object.entries(input.changes))
      if (value === null) delete host.items[key];
      else host.items[key] = structuredClone(value);
    host.generation += 1;
    return { type: "extras", ...structuredClone(host) };
  };
  return { host, request };
}

let ids = 0;
function device(
  request: ExtrasSyncPorts["request"],
  options: { serverId?: string; storage?: ReturnType<typeof memory>; bots?: string[] } = {},
) {
  const storage = options.storage ?? memory();
  const store = createBotExtrasStore(storage);
  const serverId = options.serverId ?? "mac";
  const bots = new Set(options.bots ?? ["bot", "team"]);
  return {
    store,
    storage,
    change: (update: (extras: BotExtras) => BotExtras) => store.change(update),
    sync: () =>
      syncExtrasOnce({
        serverId,
        store,
        storage,
        request,
        current: () => true,
        speaksFor: () => (_kind, id) => bots.has(id),
        computers: () => ["mac", "laptop"],
        createId: () => `copy-${++ids}`,
        now: () => 1,
      }),
    get extras() {
      return store.getSnapshot();
    },
  };
}

const playbook = (id: string, steps: string): Playbook => ({
  id,
  name: id,
  triggers: [],
  steps,
});
const withPlaybooks =
  (...rows: Playbook[]) =>
  (extras: BotExtras) => ({
    ...extras,
    playbooks: { ...extras.playbooks, bot: rows },
  });

describe("Bot extras sync", () => {
  it("carries everything a device already had to the computer and on to another device", async () => {
    const mac = computer();
    const first = device(mac.request);
    await first.change((extras) => ({
      ...withPlaybooks(playbook("triage", "Sort it."))(extras),
      teamInstructions: { team: "Be brief." },
      presets: [{ id: "p", name: "Inbox", instructions: "Read mail.", playbooks: [] }],
      teamColors: { team: "#123456" },
      newBotModel: { serverId: "mac", provider: "claude", model: "m" },
    }));
    await first.sync();
    const second = device(mac.request);
    await second.sync();
    expect(second.extras).toEqual(first.extras);
    expect(first.extras.playbooks.bot).toHaveLength(1);
  });

  it("removes on the other device only what was removed, not what it never had", async () => {
    const mac = computer();
    const first = device(mac.request);
    const second = device(mac.request);
    await first.change(withPlaybooks(playbook("a", "A"), playbook("b", "B")));
    await first.sync();
    await second.sync();
    await second.change((extras) => ({ ...extras, teamInstructions: { team: "Mine." } }));
    await first.change(withPlaybooks(playbook("b", "B")));
    await first.sync();
    await second.sync();
    await first.sync();
    for (const each of [first, second]) {
      expect(each.extras.playbooks.bot).toEqual([playbook("b", "B")]);
      expect(each.extras.teamInstructions).toEqual({ team: "Mine." });
    }
  });

  it("keeps both writings when a playbook changed in two places", async () => {
    const mac = computer();
    const first = device(mac.request);
    const second = device(mac.request);
    await first.change(withPlaybooks(playbook("a", "start")));
    await first.sync();
    await second.sync();
    await first.change(withPlaybooks(playbook("a", "from the first")));
    await second.change(withPlaybooks(playbook("a", "from the second")));
    await first.sync();
    await second.sync();
    await first.sync();
    for (const each of [first, second])
      expect(each.extras.playbooks.bot.map((row) => row.steps).toSorted()).toEqual([
        "from the first",
        "from the second",
      ]);
  });

  it("does not send a Bot's extras to a computer that does not speak for it", async () => {
    const laptop = computer();
    const first = device(laptop.request, { serverId: "laptop", bots: [] });
    await first.change(withPlaybooks(playbook("a", "A")));
    await first.sync();
    expect(laptop.host.items).toEqual({});
    expect(first.extras.playbooks.bot).toHaveLength(1);
  });

  it("gives a preset to one computer only", async () => {
    const mac = computer();
    const laptop = computer();
    const storage = memory();
    const toMac = device(mac.request, { storage });
    await toMac.change((extras) => ({
      ...extras,
      presets: [{ id: "p", name: "Inbox", instructions: "", playbooks: [] }],
    }));
    await toMac.sync();
    const toLaptop = device(laptop.request, { storage, serverId: "laptop" });
    await toLaptop.sync();
    expect(Object.keys(mac.host.items)).toEqual(["preset/p"]);
    expect(laptop.host.items).toEqual({});
  });

  it("leaves what a newer app saved where it is", async () => {
    const mac = computer();
    mac.host.items = { "later-kind/bot/x": { new: true }, "pb/bot/z": { shape: "unknown" } };
    const first = device(mac.request);
    await first.change(withPlaybooks(playbook("a", "A")));
    await first.sync();
    await first.sync();
    expect(mac.host.items["later-kind/bot/x"]).toEqual({ new: true });
    expect(mac.host.items["pb/bot/z"]).toEqual({ shape: "unknown" });
  });

  it("sends again after a refused save without treating it as a second edit", async () => {
    const mac = computer();
    let refuse = false;
    const first = device(async (input) => {
      if (refuse && input.action === "save_extras")
        return { type: "conflict", generation: mac.host.generation };
      return mac.request(input);
    });
    await first.change(withPlaybooks(playbook("a", "start")));
    await first.sync();
    refuse = true;
    await first.change(withPlaybooks(playbook("a", "edited")));
    await first.sync();
    refuse = false;
    await first.sync();
    expect(mac.host.items["pb/bot/a"]).toEqual(playbook("a", "edited"));
    expect(first.extras.playbooks.bot).toEqual([playbook("a", "edited")]);
  });

  it("keeps one copy of the same earlier version recorded by two devices", async () => {
    const mac = computer();
    const first = device(mac.request);
    const second = device(mac.request);
    const version = { name: "Bot", instructions: "Before." };
    await first.change((extras) => ({ ...extras, history: { bot: [{ at: 1000, ...version }] } }));
    await second.change((extras) => ({ ...extras, history: { bot: [{ at: 4000, ...version }] } }));
    await first.sync();
    await second.sync();
    await second.sync();
    expect(second.extras.history.bot).toEqual([{ at: 1000, ...version }]);
    expect(Object.keys(mac.host.items)).toEqual(["ver/bot/1000"]);
  });

  it("does nothing when the saved document cannot be read", async () => {
    const mac = computer();
    mac.host.items = { "pb/bot/a": playbook("a", "A") };
    const storage = memory();
    storage.values.set("amble-bot-extras-v1", "not json");
    const broken = device(mac.request, { storage });
    await expect(broken.sync()).rejects.toThrow("BOT_EXTRAS_UNREADABLE");
    expect(mac.host.items).toEqual({ "pb/bot/a": playbook("a", "A") });
    expect(storage.values.get("amble-bot-extras-v1")).toBe("not json");
  });

  it("starts from the device's own document when nothing is anywhere", async () => {
    const mac = computer();
    const first = device(mac.request);
    await first.sync();
    expect(first.extras).toEqual(emptyBotExtras());
    expect(mac.host.generation).toBe(0);
    expect(first.storage.values.has("amble-bot-extras-v1")).toBe(false);
  });
});
