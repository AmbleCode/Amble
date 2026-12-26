// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { access, chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Writable } from "node:stream";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { ScheduleStore } from "./store.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

describe("ScheduleStore", () => {
  let tempDir: string;
  let store: ScheduleStore;

  beforeEach(async () => {
    tempDir = await createTempDir("schedule-store-test-", { cleanup: "manual" });
    store = new ScheduleStore(tempDir, createTestLogger());
  });

  afterEach(async () => {
    await removeTempDir(tempDir);
  });

  test("unloading proof blocks active heartbeat targets and detects later schedule writes", async () => {
    const agentId = "c83f9255-9504-497a-8c0c-36ef880f2d09";
    const before = await store.captureIdleRuntimeGuard(agentId);
    expect(before()).toBe(true);
    const schedule = await store.create({
      name: "heartbeat",
      prompt: "continue",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "agent", agentId },
      status: "active",
      createdAt: "2026-10-22T00:00:00.000Z",
      updatedAt: "2026-10-22T00:00:00.000Z",
      nextRunAt: "2026-10-22T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    expect(before()).toBe(false);
    expect((await store.captureIdleRuntimeGuard(agentId))()).toBe(false);
    await store.update(schedule.id, (current) => ({ ...current, status: "paused" }));
    const paused = await store.captureIdleRuntimeGuard(agentId);
    expect(paused()).toBe(true);
    const pending = store.update(schedule.id, (current) => ({ ...current, status: "active" }));
    expect(paused()).toBe(false);
    await pending;
    expect((await store.captureIdleRuntimeGuard(agentId))()).toBe(false);
  });

  test("unreadable schedule intent cannot authorize unloading", async () => {
    await writeFile(join(tempDir, "unreadable.json"), "{invalid");
    expect((await store.captureIdleRuntimeGuard("agent"))()).toBe(false);
  });

  test.each(["get", "update", "delete"] as const)(
    "%s denies traversal IDs without reading or changing sibling files",
    async (operation) => {
      const schedules = join(tempDir, "schedules");
      await mkdir(schedules);
      const scoped = new ScheduleStore(schedules, createTestLogger());
      const created = await scoped.create({
        name: "fixture",
        prompt: "fixture",
        cadence: { type: "every", everyMs: 60_000 },
        target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
        status: "paused",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        nextRunAt: null,
        lastRunAt: null,
        pausedAt: null,
        expiresAt: null,
        maxRuns: null,
        runs: [],
      });
      const siblingPath = join(tempDir, "outside.json");
      const original = JSON.stringify({ ...created, id: "../outside" });
      await writeFile(siblingPath, original);
      let updaterCalled = false;
      for (const id of [
        "../outside",
        "..\\outside",
        join(tempDir, "outside"),
        "outside:stream",
        "bad\0id",
      ]) {
        let request: Promise<unknown>;
        if (operation === "get") request = scoped.get(id);
        else if (operation === "delete") request = scoped.delete(id);
        else {
          request = scoped.update(id, (schedule) => {
            updaterCalled = true;
            return { ...schedule, prompt: "changed" };
          });
        }
        await expect(request).rejects.toThrow("Invalid schedule id");
        expect(await readFile(siblingPath, "utf8")).toBe(original);
      }
      expect(updaterCalled).toBe(false);
      expect(await scoped.get(created.id)).toEqual(created);
    },
  );

  test.each([
    "legacy-schedule",
    "3f80d980-62ef-41ca-a803-286513001471",
    "Legacy with spaces",
    "legacy.1",
    "旧计划",
  ])("preserves valid saved ID %s through get, update and delete", async (id) => {
    const created = await store.create({
      name: "legacy",
      prompt: "before",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "paused",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: null,
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    const legacy = { ...created, id };
    await writeFile(join(tempDir, `${id}.json`), JSON.stringify(legacy));
    // A store remembers the files it has read until a write goes through a store, so a file
    // placed by hand is read by a store opened after it.
    const reopened = new ScheduleStore(tempDir, createTestLogger());
    expect(await reopened.get(id)).toEqual(legacy);
    expect(
      await reopened.update(id, (schedule) => ({ ...schedule, prompt: "after" })),
    ).toMatchObject({
      id,
      prompt: "after",
    });
    await reopened.delete(id);
    expect(await reopened.get(id)).toBeNull();
    expect(await reopened.get(created.id)).toEqual(created);
  });

  test("creates and reloads schedules from disk", async () => {
    const created = await store.create({
      name: "Morning summary",
      prompt: "Summarize new commits",
      cadence: { type: "every", everyMs: 60_000 },
      target: {
        type: "new-agent",
        config: {
          provider: "claude",
          cwd: tempDir,
        },
      },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });

    const reloaded = new ScheduleStore(tempDir, createTestLogger());
    const listed = await reloaded.list();

    expect(created.id).toHaveLength(8);
    expect(listed).toEqual([created]);
  });

  test("reports an invalid schedule file once during initial load and lists the rest", async () => {
    const created = await store.create({
      name: "Morning summary",
      prompt: "Summarize new commits",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    await writeFile(join(tempDir, "notes.json"), JSON.stringify({ hello: "world" }));
    const logLines: Array<{ msg: string; filePath?: string }> = [];
    const logger = pino(
      { level: "error" },
      new Writable({
        write(chunk, _encoding, callback) {
          logLines.push(JSON.parse(chunk.toString("utf8")));
          callback();
        },
      }),
    );
    const reloaded = new ScheduleStore(tempDir, logger);

    const [firstList, activeList, fetched] = await Promise.all([
      reloaded.list(),
      reloaded.listActive(),
      reloaded.get(created.id),
    ]);
    expect(firstList).toEqual([created]);
    expect(activeList).toEqual([created]);
    expect(fetched).toEqual(created);
    expect(await reloaded.list()).toEqual([created]);
    expect(await reloaded.get("notes")).toBeNull();

    expect(logLines.map(({ msg, filePath }) => ({ msg, filePath }))).toEqual([
      {
        msg: "Skipping invalid schedule file",
        filePath: join(tempDir, "notes.json"),
      },
    ]);
  });

  test("skips and logs a schedule file whose filename does not match its id", async () => {
    const created = await store.create({
      name: "Canonical",
      prompt: "Run canonical",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    const renamedPath = join(tempDir, "renamed-copy.json");
    await writeFile(
      renamedPath,
      JSON.stringify({
        ...created,
        id: "abc12345",
        name: "Renamed",
      }),
    );

    const logLines: Array<{ msg: string; filePath?: string; scheduleId?: string }> = [];
    const logger = pino(
      { level: "error" },
      new Writable({
        write(chunk, _encoding, callback) {
          logLines.push(JSON.parse(chunk.toString("utf8")));
          callback();
        },
      }),
    );
    const reloaded = new ScheduleStore(tempDir, logger);

    expect(await reloaded.list()).toEqual([created]);
    expect(await reloaded.get("abc12345")).toBeNull();
    expect(
      logLines.map(({ msg, filePath, scheduleId }) => ({ msg, filePath, scheduleId })),
    ).toEqual([
      {
        msg: "Skipping schedule file whose name does not match its id",
        filePath: renamedPath,
        scheduleId: "abc12345",
      },
    ]);
  });

  test("quarantines an all-NUL schedule file instead of skipping it forever", async () => {
    await writeFile(join(tempDir, "746b6fec.json"), Buffer.alloc(2048));
    expect(await store.list()).toEqual([]);
    expect(store.quarantinedFileCount).toBe(1);
    await expect(readFile(join(tempDir, "746b6fec.json"))).rejects.toMatchObject({
      code: "ENOENT",
    });
    const { readdir } = await import("node:fs/promises");
    const moved = await readdir(join(tempDir, ".quarantine"));
    expect(moved).toHaveLength(1);
    expect(await store.list()).toEqual([]);
    expect(store.quarantinedFileCount).toBe(1);
  });

  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "fails initial load when a schedule file cannot be read and retries once readable",
    async () => {
      const unreadablePath = join(tempDir, "unreadable.json");
      await writeFile(unreadablePath, "{}");
      await chmod(unreadablePath, 0o000);

      try {
        await expect(store.list()).rejects.toMatchObject({ code: "EACCES" });
      } finally {
        await chmod(unreadablePath, 0o644);
      }

      expect(await store.list()).toEqual([]);
    },
  );

  test("serves list, listActive, and get from memory with zero disk syscalls after initial load", async () => {
    const active = await store.create({
      name: "Active schedule",
      prompt: "Run periodically",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    const paused = await store.create({
      name: "Paused schedule",
      prompt: "Paused work",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "paused",
      createdAt: "2026-01-01T00:01:00.000Z",
      updatedAt: "2026-01-01T00:01:00.000Z",
      nextRunAt: null,
      lastRunAt: null,
      pausedAt: "2026-01-01T00:01:00.000Z",
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    const completed = await store.create({
      name: "Completed schedule",
      prompt: "Already done",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "completed",
      createdAt: "2026-01-01T00:02:00.000Z",
      updatedAt: "2026-01-01T00:02:00.000Z",
      nextRunAt: null,
      lastRunAt: "2026-01-01T00:02:00.000Z",
      pausedAt: null,
      expiresAt: null,
      maxRuns: 1,
      runs: [],
    });

    const reloaded = new ScheduleStore(tempDir, createTestLogger());
    expect(await reloaded.list()).toEqual([active, paused, completed]);

    // Removing the backing directory proves repeated reads issue zero mkdir/readdir/stat/readFile calls.
    await removeTempDir(tempDir);

    expect(await reloaded.list()).toEqual([active, paused, completed]);
    expect(await reloaded.listActive()).toEqual([active]);
    expect(await reloaded.get(active.id)).toEqual(active);
    expect(await reloaded.get(paused.id)).toEqual(paused);
    expect(await reloaded.get(completed.id)).toEqual(completed);
    expect(await reloaded.get("missing01")).toBeNull();
    await expect(access(tempDir)).rejects.toMatchObject({ code: "ENOENT" });
  });

  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "lists an unchanged schedule file without reading it again",
    async () => {
      const created = await store.create({
        name: "Finished one-shot",
        prompt: "Summarize new commits",
        cadence: { type: "every", everyMs: 60_000 },
        target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
        status: "completed",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        nextRunAt: null,
        lastRunAt: "2026-01-01T00:01:00.000Z",
        pausedAt: null,
        expiresAt: null,
        maxRuns: 1,
        runs: [],
      });
      expect(await store.list()).toEqual([created]);

      await chmod(join(tempDir, `${created.id}.json`), 0o000);

      expect(await store.list()).toEqual([created]);
    },
  );

  test("lists the new content of a schedule file that was rewritten or removed", async () => {
    const created = await store.create({
      name: "before",
      prompt: "before",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    expect(await store.list()).toEqual([created]);

    const other = new ScheduleStore(tempDir, createTestLogger());
    const updated = await other.update(created.id, (schedule) => ({ ...schedule, name: "after" }));
    expect(await store.list()).toEqual([updated]);

    await other.delete(created.id);
    expect(await store.list()).toEqual([]);
  });

  test("persists creates, updates, and deletes across a fresh ScheduleStore restart", async () => {
    const kept = await store.create({
      name: "kept",
      prompt: "before",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    const removed = await store.create({
      name: "removed",
      prompt: "delete me",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "active",
      createdAt: "2026-01-01T00:01:00.000Z",
      updatedAt: "2026-01-01T00:01:00.000Z",
      nextRunAt: "2026-01-01T00:02:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });

    const updated = await store.update(kept.id, (schedule) => ({
      ...schedule,
      name: "after",
      status: "completed" as const,
      nextRunAt: null,
    }));
    await store.delete(removed.id);

    expect(await store.listActive()).toEqual([]);

    const restarted = new ScheduleStore(tempDir, createTestLogger());
    expect(await restarted.list()).toEqual([updated]);
    expect(await restarted.listActive()).toEqual([]);
    expect(await restarted.get(kept.id)).toEqual(updated);
    expect(await restarted.get(removed.id)).toBeNull();
  });

  test.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "leaves memory unchanged and skips onChange when disk persistence fails",
    async () => {
      const changes: Array<{ id: string; change: "write" | "delete" }> = [];
      const observedStore = new ScheduleStore(tempDir, createTestLogger(), (schedule, change) => {
        changes.push({ id: schedule.id, change });
      });
      const created = await observedStore.create({
        name: "Original",
        prompt: "Original prompt",
        cadence: { type: "every", everyMs: 60_000 },
        target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
        status: "active",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        nextRunAt: "2026-01-01T00:01:00.000Z",
        lastRunAt: null,
        pausedAt: null,
        expiresAt: null,
        maxRuns: null,
        runs: [],
      });
      changes.length = 0;

      await chmod(tempDir, 0o555);
      try {
        await expect(
          observedStore.create({
            name: "Should fail",
            prompt: "Never stored",
            cadence: { type: "every", everyMs: 60_000 },
            target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
            status: "active",
            createdAt: "2026-01-01T00:02:00.000Z",
            updatedAt: "2026-01-01T00:02:00.000Z",
            nextRunAt: "2026-01-01T00:03:00.000Z",
            lastRunAt: null,
            pausedAt: null,
            expiresAt: null,
            maxRuns: null,
            runs: [],
          }),
        ).rejects.toThrow();

        await expect(
          observedStore.update(created.id, (schedule) => ({
            ...schedule,
            name: "Mutated",
            status: "completed" as const,
            nextRunAt: null,
          })),
        ).rejects.toThrow();

        await expect(observedStore.delete(created.id)).rejects.toThrow();

        expect(changes).toEqual([]);
        expect(await observedStore.list()).toEqual([created]);
        expect(await observedStore.listActive()).toEqual([created]);
        expect(await observedStore.get(created.id)).toEqual(created);
      } finally {
        await chmod(tempDir, 0o755);
      }

      const restarted = new ScheduleStore(tempDir, createTestLogger());
      expect(await restarted.list()).toEqual([created]);
    },
  );

  test("leaves memory unchanged when update or delete fails on the target path", async () => {
    const changes: Array<{ id: string; change: "write" | "delete" }> = [];
    const observedStore = new ScheduleStore(tempDir, createTestLogger(), (schedule, change) => {
      changes.push({ id: schedule.id, change });
    });
    const created = await observedStore.create({
      name: "Original",
      prompt: "Original prompt",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    changes.length = 0;

    // Replacing the schedule file with a non-empty directory makes atomic rename and non-recursive rm fail on all platforms.
    const schedulePath = join(tempDir, `${created.id}.json`);
    await rm(schedulePath);
    await mkdir(schedulePath);
    await writeFile(join(schedulePath, "blocker"), "blocked");

    await expect(
      observedStore.update(created.id, (schedule) => ({
        ...schedule,
        name: "Mutated",
        status: "completed" as const,
        nextRunAt: null,
      })),
    ).rejects.toThrow();

    await expect(observedStore.delete(created.id)).rejects.toThrow();

    expect(changes).toEqual([]);
    expect(await observedStore.list()).toEqual([created]);
    expect(await observedStore.listActive()).toEqual([created]);
    expect(await observedStore.get(created.id)).toEqual(created);
  });

  test("returns defensive clones across list, listActive, get, create, update, and onChange", async () => {
    const observed: StoredSchedule[] = [];
    const observedStore = new ScheduleStore(tempDir, createTestLogger(), (schedule) => {
      schedule.name = "mutated-by-observer";
      schedule.runs.push({ id: "observer-run" } as never);
      observed.push(schedule);
    });
    const created = await observedStore.create({
      name: "Morning summary",
      prompt: "Summarize new commits",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });
    const expected = structuredClone(created);

    created.name = "mutated-create";
    created.runs.push({ id: "create-run" } as never);

    const [fromList] = await observedStore.list();
    fromList.name = "mutated-list";
    fromList.runs.push({ id: "list-run" } as never);

    const [fromActive] = await observedStore.listActive();
    fromActive.name = "mutated-active";
    fromActive.runs.push({ id: "active-run" } as never);

    const fromGet = await observedStore.get(expected.id);
    expect(fromGet).not.toBeNull();
    fromGet!.name = "mutated-get";
    fromGet!.runs.push({ id: "get-run" } as never);

    const updated = await observedStore.update(expected.id, (schedule) => ({
      ...schedule,
      prompt: "Updated prompt",
    }));
    expect(updated).not.toBeNull();
    const expectedUpdated = structuredClone(updated!);
    updated!.name = "mutated-update";
    updated!.runs.push({ id: "update-run" } as never);

    const upserted = await observedStore.upsertByNameAndTarget("Morning summary", expected.target, {
      create: () => {
        throw new Error("should match existing schedule");
      },
      update: (schedule) => ({
        ...schedule,
        prompt: "Upserted prompt",
      }),
    });
    const expectedUpserted = structuredClone(upserted);
    upserted.name = "mutated-upsert";
    upserted.runs.push({ id: "upsert-run" } as never);

    expect(expectedUpdated.prompt).toBe("Updated prompt");
    expect(observed).toHaveLength(3);
    expect(await observedStore.list()).toEqual([expectedUpserted]);
    expect(await observedStore.listActive()).toEqual([expectedUpserted]);
    expect(await observedStore.get(expected.id)).toEqual(expectedUpserted);
  });

  test("isolates two ScheduleStore instances across distinct directories with identical ids", async () => {
    const dirA = join(tempDir, "host-a");
    const dirB = join(tempDir, "host-b");
    await mkdir(dirA, { recursive: true });
    await mkdir(dirB, { recursive: true });

    const sharedId = "deadbeef";
    const recordA: StoredSchedule = {
      id: sharedId,
      name: "Host A",
      prompt: "Run on A",
      cadence: { type: "every", everyMs: 60_000 },
      target: { type: "new-agent", config: { provider: "claude", cwd: dirA } },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    };
    const recordB: StoredSchedule = {
      ...recordA,
      name: "Host B",
      prompt: "Run on B",
      target: { type: "new-agent", config: { provider: "codex", cwd: dirB } },
      status: "completed",
      nextRunAt: null,
    };
    await writeFile(join(dirA, `${sharedId}.json`), JSON.stringify(recordA));
    await writeFile(join(dirB, `${sharedId}.json`), JSON.stringify(recordB));

    const storeA = new ScheduleStore(dirA, createTestLogger());
    const storeB = new ScheduleStore(dirB, createTestLogger());

    const [loadedA, loadedB] = await Promise.all([storeA.get(sharedId), storeB.get(sharedId)]);
    expect(loadedA).toEqual(recordA);
    expect(loadedB).toEqual(recordB);
    expect(await storeA.listActive()).toEqual([recordA]);
    expect(await storeB.listActive()).toEqual([]);

    await storeA.update(sharedId, (schedule) => ({ ...schedule, prompt: "Updated A" }));
    expect((await storeB.get(sharedId))?.prompt).toBe("Run on B");

    await storeA.delete(sharedId);
    expect(await storeA.get(sharedId)).toBeNull();
    expect(await storeB.get(sharedId)).toEqual(recordB);
  });

  test("update round-trips an updated schedule to disk", async () => {
    const created = await store.create({
      name: "before",
      prompt: "before",
      cadence: { type: "every", everyMs: 60_000 },
      target: {
        type: "new-agent",
        config: { provider: "claude", cwd: tempDir },
      },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });

    const updated = {
      ...created,
      name: "after",
      prompt: "after",
      cadence: { type: "cron" as const, expression: "0 9 * * *" },
      target: {
        type: "new-agent" as const,
        config: { provider: "codex", cwd: "/elsewhere", modeId: "full-access" },
      },
      nextRunAt: "2026-01-01T09:00:00.000Z",
      updatedAt: "2026-01-01T00:00:30.000Z",
    };
    await store.update(created.id, () => updated);

    const reloaded = await new ScheduleStore(tempDir, createTestLogger()).get(created.id);
    expect(reloaded).toEqual(updated);
  });

  test("deletes schedules from disk", async () => {
    const created = await store.create({
      name: null,
      prompt: "Check status",
      cadence: { type: "every", everyMs: 30_000 },
      target: {
        type: "new-agent",
        config: {
          provider: "claude",
          cwd: tempDir,
        },
      },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:00:30.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });

    await store.delete(created.id);

    expect(await store.get(created.id)).toBeNull();
    expect(await store.list()).toEqual([]);
  });

  test("serializes concurrent updates on one schedule without losing writes", async () => {
    const created = await store.create({
      name: "before",
      prompt: "before",
      cadence: { type: "every", everyMs: 60_000 },
      target: {
        type: "new-agent",
        config: { provider: "claude", cwd: tempDir },
      },
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });

    let releaseFirstUpdate: (() => void) | null = null;
    const firstUpdateBlocked = new Promise<void>((resolve) => {
      releaseFirstUpdate = resolve;
    });
    let firstUpdaterEntered: (() => void) | null = null;
    const firstUpdaterStarted = new Promise<void>((resolve) => {
      firstUpdaterEntered = resolve;
    });
    let secondSawRunCount = -1;

    const firstUpdate = store.update(created.id, async (schedule) => {
      firstUpdaterEntered?.();
      await firstUpdateBlocked;
      return {
        ...schedule,
        runs: [
          ...schedule.runs,
          {
            id: "run-1",
            scheduledFor: "2026-01-01T00:01:00.000Z",
            startedAt: "2026-01-01T00:01:00.000Z",
            endedAt: null,
            status: "running" as const,
            agentId: null,
            output: null,
            error: null,
          },
        ],
      };
    });
    await firstUpdaterStarted;

    const secondUpdate = store.update(created.id, (schedule) => {
      secondSawRunCount = schedule.runs.length;
      return {
        ...schedule,
        prompt: "after",
      };
    });

    releaseFirstUpdate?.();
    const [, second] = await Promise.all([firstUpdate, secondUpdate]);

    expect(secondSawRunCount).toBe(1);
    expect(second).toMatchObject({
      prompt: "after",
      runs: [{ id: "run-1" }],
    });
    await expect(
      new ScheduleStore(tempDir, createTestLogger()).get(created.id),
    ).resolves.toMatchObject({
      prompt: "after",
      runs: [{ id: "run-1" }],
    });
  });

  test("revalidates a named target match after waiting for the schedule update queue", async () => {
    class GatedListScheduleStore extends ScheduleStore {
      private listGate: {
        entered: () => void;
        release: Promise<void>;
      } | null = null;

      gateNextList(gate: { entered: () => void; release: Promise<void> }): void {
        this.listGate = gate;
      }

      override async list() {
        const schedules = await super.list();
        const gate = this.listGate;
        if (gate) {
          this.listGate = null;
          gate.entered();
          await gate.release;
        }
        return schedules;
      }
    }

    const gatedStore = new GatedListScheduleStore(tempDir, createTestLogger());
    const target = {
      type: "new-agent" as const,
      config: { provider: "claude" as const, cwd: tempDir },
    };
    const created = await gatedStore.create({
      name: "race",
      prompt: "before",
      cadence: { type: "every", everyMs: 60_000 },
      target,
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    });

    let releaseCompletion: (() => void) | null = null;
    const completionBlocked = new Promise<void>((resolve) => {
      releaseCompletion = resolve;
    });
    let completionEntered: (() => void) | null = null;
    const completionStarted = new Promise<void>((resolve) => {
      completionEntered = resolve;
    });
    const completeOriginal = gatedStore.update(created.id, async (schedule) => {
      completionEntered?.();
      await completionBlocked;
      return {
        ...schedule,
        status: "completed" as const,
        nextRunAt: null,
        updatedAt: "2026-01-01T00:00:30.000Z",
      };
    });
    await completionStarted;

    let releaseUpsertList: (() => void) | null = null;
    const upsertListBlocked = new Promise<void>((resolve) => {
      releaseUpsertList = resolve;
    });
    let upsertListEntered: (() => void) | null = null;
    const upsertListed = new Promise<void>((resolve) => {
      upsertListEntered = resolve;
    });
    gatedStore.gateNextList({
      entered: () => upsertListEntered?.(),
      release: upsertListBlocked,
    });

    const upsert = gatedStore.upsertByNameAndTarget("race", target, {
      create: () => ({
        name: "race",
        prompt: "after",
        cadence: { type: "every", everyMs: 60_000 },
        target,
        status: "active",
        createdAt: "2026-01-01T00:01:00.000Z",
        updatedAt: "2026-01-01T00:01:00.000Z",
        nextRunAt: "2026-01-01T00:02:00.000Z",
        lastRunAt: null,
        pausedAt: null,
        expiresAt: null,
        maxRuns: null,
        runs: [],
      }),
      update: () => {
        throw new Error("stale identity match should not update");
      },
    });

    await upsertListed;
    releaseCompletion?.();
    await completeOriginal;
    releaseUpsertList?.();

    const upserted = await upsert;
    expect(upserted.id).not.toBe(created.id);
    expect(upserted).toMatchObject({
      name: "race",
      prompt: "after",
      status: "active",
    });
    await expect(gatedStore.get(created.id)).resolves.toMatchObject({
      status: "completed",
      prompt: "before",
    });
    expect(await gatedStore.list()).toHaveLength(2);
  });

  // Amble keeps saved legacy names with dots readable, so Amble's "foo.bar" case is not rejected.
  test.each(["../sibling", "../config", "a/b", "a\\b", ".", "..", "", "abc\0def"])(
    "rejects invalid schedule id %j across get, update, and delete without touching parent files",
    async (invalidId) => {
      const schedulesDir = join(tempDir, "schedules");
      const scopedStore = new ScheduleStore(schedulesDir, createTestLogger());
      const configPath = join(tempDir, "config.json");
      const siblingPath = join(tempDir, "sibling.json");
      const configContent = JSON.stringify({ port: 6767 });
      const siblingContent = JSON.stringify({
        id: "../sibling",
        name: "outside",
        prompt: "do not touch",
        cadence: { type: "every", everyMs: 60_000 },
        target: { type: "new-agent", config: { provider: "claude", cwd: tempDir } },
        status: "active",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        nextRunAt: "2026-01-01T00:01:00.000Z",
        lastRunAt: null,
        pausedAt: null,
        expiresAt: null,
        maxRuns: null,
        runs: [],
      });
      await writeFile(configPath, configContent);
      await writeFile(siblingPath, siblingContent);

      await expect(scopedStore.get(invalidId)).rejects.toThrow(/invalid schedule id/i);
      await expect(
        scopedStore.update(invalidId, (schedule) => ({ ...schedule, prompt: "mutated" })),
      ).rejects.toThrow(/invalid schedule id/i);
      await expect(scopedStore.delete(invalidId)).rejects.toThrow(/invalid schedule id/i);

      expect(await readFile(configPath, "utf-8")).toBe(configContent);
      expect(await readFile(siblingPath, "utf-8")).toBe(siblingContent);
    },
  );

  test("ignores persisted schedule files with invalid ids during list and upsertByNameAndTarget", async () => {
    const schedulesDir = join(tempDir, "schedules");
    const scopedStore = new ScheduleStore(schedulesDir, createTestLogger());
    const siblingPath = join(tempDir, "sibling.json");
    const siblingContent = JSON.stringify({ hello: "outside" });
    await writeFile(siblingPath, siblingContent);

    const target = {
      type: "new-agent" as const,
      config: { provider: "claude" as const, cwd: tempDir },
    };
    const scheduleWithInvalidId = {
      id: "../sibling",
      name: "poisoned",
      prompt: "before",
      cadence: { type: "every" as const, everyMs: 60_000 },
      target,
      status: "active" as const,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      nextRunAt: "2026-01-01T00:01:00.000Z",
      lastRunAt: null,
      pausedAt: null,
      expiresAt: null,
      maxRuns: null,
      runs: [],
    };
    await mkdir(schedulesDir, { recursive: true });
    await writeFile(join(schedulesDir, "poisoned.json"), JSON.stringify(scheduleWithInvalidId));

    expect(await scopedStore.list()).toEqual([]);

    const upserted = await scopedStore.upsertByNameAndTarget("poisoned", target, {
      create: () => ({
        name: "poisoned",
        prompt: "safe",
        cadence: { type: "every", everyMs: 60_000 },
        target,
        status: "active",
        createdAt: "2026-01-01T00:02:00.000Z",
        updatedAt: "2026-01-01T00:02:00.000Z",
        nextRunAt: "2026-01-01T00:03:00.000Z",
        lastRunAt: null,
        pausedAt: null,
        expiresAt: null,
        maxRuns: null,
        runs: [],
      }),
      update: () => {
        throw new Error("should not update schedule with invalid id");
      },
    });

    expect(upserted.id).toMatch(/^[0-9a-f]{8}$/);
    expect(await readFile(siblingPath, "utf-8")).toBe(siblingContent);
  });

  test.each(["deadbeef", "schedule-1", "my_schedule_2", "00000000-0000-0000-0000-000000000322"])(
    "allows legitimate schedule id format %s across get, update, and delete",
    async (validId) => {
      const schedulesDir = join(tempDir, "schedules");
      const scopedStore = new ScheduleStore(schedulesDir, createTestLogger());
      await mkdir(schedulesDir, { recursive: true });
      const record = {
        id: validId,
        name: "legacy",
        prompt: "before",
        cadence: { type: "every" as const, everyMs: 60_000 },
        target: {
          type: "new-agent" as const,
          config: { provider: "claude" as const, cwd: tempDir },
        },
        status: "active" as const,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        nextRunAt: "2026-01-01T00:01:00.000Z",
        lastRunAt: null,
        pausedAt: null,
        expiresAt: null,
        maxRuns: null,
        runs: [],
      };
      await writeFile(join(schedulesDir, `${validId}.json`), JSON.stringify(record));

      expect(await scopedStore.get(validId)).toEqual(record);
      const updated = await scopedStore.update(validId, (current) => ({
        ...current,
        prompt: "after",
      }));
      expect(updated?.prompt).toBe("after");
      await scopedStore.delete(validId);
      expect(await scopedStore.get(validId)).toBeNull();
    },
  );
});
