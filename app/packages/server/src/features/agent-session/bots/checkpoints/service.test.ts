import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BotsCheckpointsService } from "./service.js";
import { createBotsCheckpointsRpc } from "./rpc.js";
import type { BotCheckpointSettingsRecord } from "./contracts.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

function fixture() {
  const root = createTempDirSync("amble-checkpoints-", { cleanup: "manual" });
  const shadow = path.join(root, "shadow");
  const work = path.join(root, "work");
  mkdirSync(work, { recursive: true });
  writeFileSync(path.join(work, "alpha.txt"), "one\n");
  writeFileSync(path.join(work, "beta.txt"), "two\n");
  // A project git directory must never be discovered or written by the shadow tree.
  mkdirSync(path.join(work, ".git"), { recursive: true });
  writeFileSync(path.join(work, ".git", "sentinel"), "untouched\n");
  let settings: BotCheckpointSettingsRecord = { enabled: true };
  let now = new Date(2026, 10, 1, 12).getTime();
  const service = new BotsCheckpointsService({
    now: () => now,
    shadowRoot: shadow,
    readSettings: () => settings,
    saveSettings: (next) => {
      settings = next;
    },
    resolveBotWorkspace: async (botId) =>
      botId === "bot-1" ? { workspaceId: "ws-1", cwd: work } : null,
  });
  return {
    root,
    work,
    service,
    setEnabled: (enabled: boolean) => {
      settings = { enabled };
    },
    nextDay: () => {
      now += 24 * 60 * 60 * 1000;
    },
  };
}

describe("Bot checkpoints", () => {
  let f: ReturnType<typeof fixture>;
  beforeEach(() => {
    f = fixture();
  });
  afterEach(() => {
    removeTempDirSync(f.root);
  });

  it("snapshots, shows what would change, and restores real working files", async () => {
    const first = await f.service.snapshot("bot-1");
    expect(first.created).toBe(true);
    expect(first.checkpoint?.files).toBe(2);

    writeFileSync(path.join(f.work, "alpha.txt"), "changed\n");
    writeFileSync(path.join(f.work, "gamma.txt"), "new\n");
    unlinkSync(path.join(f.work, "beta.txt"));

    const shown = await f.service.show("bot-1", first.checkpoint!.id);
    expect(shown.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "alpha.txt", status: "modified" }),
        expect.objectContaining({ path: "gamma.txt", status: "added" }),
        expect.objectContaining({ path: "beta.txt", status: "deleted" }),
      ]),
    );

    const restored = await f.service.restore("bot-1", first.checkpoint!.id);
    expect(restored.restored).toBe(true);
    expect(readFileSync(path.join(f.work, "alpha.txt"), "utf8")).toBe("one\n");
    expect(readFileSync(path.join(f.work, "beta.txt"), "utf8")).toBe("two\n");
    // The file added after the snapshot is removed by the restore, not silently kept.
    expect(() => readFileSync(path.join(f.work, "gamma.txt"))).toThrow();
    // The project's own git directory was never touched.
    expect(readFileSync(path.join(f.work, ".git", "sentinel"), "utf8")).toBe("untouched\n");
    // The safety snapshot is listed and can restore the post-snapshot state.
    const list = await f.service.list("bot-1");
    expect(list.map((row) => row.id)).toContain(restored.safetyCheckpointId);
    // Both the restored checkpoint and the safety snapshot survive the branch rewind, and every
    // listed id is a clean commit id (a separator leak would leave a newline in the next id).
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.map((row) => row.id)).toContain(first.checkpoint!.id);
    expect(list.every((row) => /^[a-f0-9]{7,64}$/u.test(row.id))).toBe(true);
    expect(list.find((row) => row.id === restored.safetyCheckpointId)?.trigger).toBe(
      "before_restore",
    );
  });

  it("keeps one copy a day and only the last seven, and restores one", async () => {
    const first = await f.service.dailyCopy("bot-1");
    expect(first?.trigger).toBe("daily");
    expect(first?.createdAt).toBeGreaterThan(1e12);
    expect(await f.service.dailyCopy("bot-1")).toBeNull();

    const taken = [first!.id];
    for (let day = 1; day <= 8; day++) {
      f.nextDay();
      writeFileSync(path.join(f.work, "alpha.txt"), `day ${day}\n`);
      taken.push((await f.service.dailyCopy("bot-1"))!.id);
    }
    const listed = (await f.service.list("bot-1")).filter((row) => row.trigger === "daily");
    expect(listed.map((row) => row.id).sort()).toEqual(taken.slice(-7).sort());
    await expect(f.service.show("bot-1", first!.id)).rejects.toMatchObject({
      code: "BOT_CHECKPOINTS_NOT_FOUND",
    });

    writeFileSync(path.join(f.work, "gamma.txt"), "new\n");
    const restored = await f.service.restore("bot-1", taken[3]!);
    expect(readFileSync(path.join(f.work, "alpha.txt"), "utf8")).toBe("day 3\n");
    expect(() => readFileSync(path.join(f.work, "gamma.txt"))).toThrow();
    expect(readFileSync(path.join(f.work, ".git", "sentinel"), "utf8")).toBe("untouched\n");
    const after = await f.service.list("bot-1");
    expect(after.find((row) => row.id === restored.safetyCheckpointId)?.trigger).toBe(
      "before_restore",
    );
    expect(after.filter((row) => row.trigger === "daily")).toHaveLength(7);
  });

  it("takes no daily copy while checkpoints are off", async () => {
    f.setEnabled(false);
    expect(await f.service.dailyCopy("bot-1")).toBeNull();
    expect(await f.service.list("bot-1")).toEqual([]);
  });

  it("hides daily copies from a client that did not ask for them", async () => {
    const copy = await f.service.dailyCopy("bot-1");
    const rpc = createBotsCheckpointsRpc(f.service);
    const owner = { ownerAllowed: () => true };
    await expect(rpc.execute(owner, { action: "list", botId: "bot-1" })).resolves.toMatchObject({
      checkpoints: [],
    });
    await expect(
      rpc.execute(owner, { action: "show", botId: "bot-1", checkpointId: copy!.id }),
    ).rejects.toMatchObject({ code: "BOT_CHECKPOINTS_NOT_FOUND" });
    await expect(
      rpc.execute(owner, { action: "list", botId: "bot-1", includeDaily: true }),
    ).resolves.toMatchObject({ checkpoints: [{ id: copy!.id, trigger: "daily" }] });
  });

  it("refuses a filesystem root and the home directory", async () => {
    const rootService = new BotsCheckpointsService({
      shadowRoot: path.join(f.root, "shadow-2"),
      readSettings: () => ({ enabled: true }),
      saveSettings: () => undefined,
      resolveBotWorkspace: async () => ({
        workspaceId: "ws-root",
        cwd: path.parse(f.root).root,
      }),
    });
    await expect(rootService.snapshot("bot-1")).rejects.toMatchObject({
      code: "BOT_CHECKPOINTS_UNSAFE_ROOT",
    });
    const homeService = new BotsCheckpointsService({
      shadowRoot: path.join(f.root, "shadow-3"),
      readSettings: () => ({ enabled: true }),
      saveSettings: () => undefined,
      resolveBotWorkspace: async () => ({ workspaceId: "ws-home", cwd: os.homedir() }),
    });
    await expect(homeService.snapshot("bot-1")).rejects.toMatchObject({
      code: "BOT_CHECKPOINTS_UNSAFE_ROOT",
    });
  });

  it("does nothing at turn start while the setting is off", async () => {
    f.setEnabled(false);
    expect(await f.service.snapshotOnTurnStart("bot-1")).toBeNull();
    await expect(f.service.snapshot("bot-1")).rejects.toMatchObject({
      code: "BOT_CHECKPOINTS_DENIED",
    });
  });

  it("refuses a Viewer before parsing", async () => {
    const rpc = createBotsCheckpointsRpc(f.service);
    await expect(
      rpc.execute({ ownerAllowed: () => false }, { action: "nope" }),
    ).rejects.toMatchObject({
      code: "BOT_CHECKPOINTS_DENIED",
    });
    const denied = vi.fn(() => false);
    await expect(
      rpc.execute({ ownerAllowed: denied }, { action: "list", botId: "bot-1" }),
    ).rejects.toMatchObject({ code: "BOT_CHECKPOINTS_DENIED" });
  });
});
