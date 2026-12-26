import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DRAFT_RETENTION_MS, FileTeachDraftStore, TeachDraftError } from "./drafts.js";
import { createTempDir } from "../../../../test-utils/temp-dir.js";

const step = (name: string) => ({
  kind: "click" as const,
  role: "button",
  name,
  selectors: [{ by: "testid" as const, selector: "[data-testid=save]" }],
});

async function store() {
  let now = 1_000_000;
  const home = await createTempDir("amble-teach-", { cleanup: "manual" });
  return {
    store: new FileTeachDraftStore(home, () => now),
    home,
    advance(ms: number) {
      now += ms;
    },
  };
}

describe("Teach draft store", () => {
  it("keeps one Owner's lesson, lists it, and opens it once", async () => {
    const { store: drafts } = await store();
    const saved = await drafts.save({
      botId: "bot-1",
      ownerId: "owner-1",
      steps: [{ kind: "navigate", url: "https://shop.example/cart", name: "Cart" }, step("Save")],
      truncated: false,
      reason: "stopped",
    });
    expect(saved.steps).toBe(2);
    expect(saved.title).toBe("Cart");
    const list = await drafts.list("owner-1", "bot-1");
    expect(list.map((entry) => entry.id)).toEqual([saved.id]);
    const opened = await drafts.get("owner-1", "bot-1", saved.id);
    expect(opened?.steps[1]).toMatchObject({ kind: "click", name: "Save" });
    expect(opened?.steps[1]?.selectors?.[0]?.selector).toBe("[data-testid=save]");
  });

  it("never returns another Owner's or another Bot's lesson", async () => {
    const { store: drafts } = await store();
    const saved = await drafts.save({
      botId: "bot-1",
      ownerId: "owner-1",
      steps: [step("Save")],
      truncated: false,
      reason: "stopped",
    });
    expect(await drafts.list("owner-2", "bot-1")).toEqual([]);
    expect(await drafts.list("owner-1", "bot-2")).toEqual([]);
    expect(await drafts.get("owner-2", "bot-1", saved.id)).toBeNull();
    expect(await drafts.get("owner-1", "bot-2", saved.id)).toBeNull();
    await expect(drafts.delete("owner-2", "bot-1", saved.id)).resolves.toBe(false);
    expect(await drafts.get("owner-1", "bot-1", saved.id)).not.toBeNull();
  });

  it("keeps no typed value that was denied, and no raw event", async () => {
    const { store: drafts, home } = await store();
    const saved = await drafts.save({
      botId: "bot-1",
      ownerId: "owner-1",
      steps: [
        { kind: "type", role: "textbox", name: "Password", redacted: "sensitive_field" },
        { kind: "type", role: "textbox", name: "Notes", value: "hello" },
      ],
      truncated: false,
      reason: "stopped",
    });
    const opened = await drafts.get("owner-1", "bot-1", saved.id);
    expect(JSON.stringify(opened)).not.toMatch(/hunter2|password-value/);
    const files = await readdir(path.join(home, "bot", "teach", "drafts"));
    const raw = await readFile(path.join(home, "bot", "teach", "drafts", files[0]!), "utf8");
    expect(raw).not.toContain("hello");
    expect(raw).not.toContain("hunter2");
    expect(raw).not.toContain("isTrusted");
    expect(raw).toContain('"entered":true');
  });

  it("writes no typed or chosen value, only that a value was entered", async () => {
    const { store: drafts, home } = await store();
    const saved = await drafts.save({
      botId: "bot-1",
      ownerId: "owner-1",
      steps: [
        { kind: "type", role: "textbox", name: "City", entered: true },
        { kind: "select", role: "combobox", name: "Size", entered: true },
        { kind: "check", role: "checkbox", name: "Gift wrap", value: "checked" },
      ],
      truncated: false,
      reason: "stopped",
    });
    const file = path.join(home, "bot", "teach", "drafts", `${saved.id}.json`);
    const raw = await readFile(file, "utf8");
    expect(raw).toContain('"entered":true');
    expect(raw).not.toMatch(/Lisbon|Large|hunter2/);
    expect(raw).toContain('"value":"checked"');
  });

  it("rewrites an older draft on read and removes the value and its echoes", async () => {
    const { store: drafts, home } = await store();
    const dir = path.join(home, "bot", "teach", "drafts");
    await mkdir(dir, { recursive: true });
    const id = "a".repeat(24);
    const at = Date.now();
    await writeFile(
      path.join(dir, `${id}.json`),
      JSON.stringify({
        version: 1,
        id,
        ownerId: "owner-1",
        botId: "bot-1",
        createdAt: at,
        updatedAt: at,
        expiresAt: at + 1_000_000,
        title: "Search Lisbon",
        truncated: false,
        reason: "stopped",
        steps: [
          {
            kind: "type",
            role: "textbox",
            name: "Search Lisbon",
            value: "Lisbon",
            selectors: [{ by: "testid", selector: "[data-testid=Lisbon]" }],
          },
          { kind: "select", role: "combobox", name: "Size", value: "Large" },
        ],
      }),
      "utf8",
    );
    const opened = await drafts.get("owner-1", "bot-1", id);
    expect(opened?.title).toBe("Recorded lesson");
    expect(opened?.steps[0]).toMatchObject({
      kind: "type",
      name: "Search [redacted]",
      entered: true,
    });
    expect(opened?.steps[0]?.value).toBeUndefined();
    expect(opened?.steps[0]?.selectors).toBeUndefined();
    expect(opened?.steps[1]).toMatchObject({ kind: "select", entered: true });
    expect(opened?.steps[1]?.value).toBeUndefined();
    const raw = await readFile(path.join(dir, `${id}.json`), "utf8");
    expect(raw).not.toMatch(/Lisbon|Large/);
    expect(raw).toContain('"entered":true');
  });

  it("expires 30 days after the last open, and an open refreshes it", async () => {
    const { store: drafts, advance } = await store();
    const saved = await drafts.save({
      botId: "bot-1",
      ownerId: "owner-1",
      steps: [step("Save")],
      truncated: false,
      reason: "stopped",
    });
    advance(DRAFT_RETENTION_MS - 1000);
    expect(await drafts.get("owner-1", "bot-1", saved.id)).not.toBeNull();
    advance(DRAFT_RETENTION_MS - 1000);
    // The open above moved the window, so it is still live.
    expect(await drafts.get("owner-1", "bot-1", saved.id)).not.toBeNull();
    advance(DRAFT_RETENTION_MS);
    expect(await drafts.get("owner-1", "bot-1", saved.id)).toBeNull();
  });

  it("deletes every lesson of a removed Bot", async () => {
    const { store: drafts } = await store();
    const one = await drafts.save({
      botId: "bot-1",
      ownerId: "owner-1",
      steps: [step("One")],
      truncated: false,
      reason: "stopped",
    });
    const two = await drafts.save({
      botId: "bot-2",
      ownerId: "owner-1",
      steps: [step("Two")],
      truncated: false,
      reason: "stopped",
    });
    await drafts.deleteBot("bot-1");
    expect(await drafts.get("owner-1", "bot-1", one.id)).toBeNull();
    expect(await drafts.get("owner-1", "bot-2", two.id)).not.toBeNull();
  });

  it("reports a missing delete instead of pretending it succeeded", async () => {
    const { store: drafts } = await store();
    expect(await drafts.delete("owner-1", "bot-1", "0".repeat(24))).toBe(false);
    await expect(drafts.get("owner-1", "bot-1", "not-an-id")).resolves.toBeNull();
    expect(new TeachDraftError("BOT_TEACH_DELETE_FAILED").code).toBe("BOT_TEACH_DELETE_FAILED");
  });
});
