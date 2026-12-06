import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  agentMessageQueueSchema,
  createSqliteAgentMessageQueueStore,
} from "../../../server/agent/agent-messages/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  DatabaseOpenError,
  DatabaseSchemaTooNewError,
  openDaemonDatabase,
  type DaemonDatabase,
} from "../../../server/database/index.js";
import { DAEMON_DATABASE_RECOVERED, openDaemonDatabaseOrQuarantine } from "./index.js";

const databases: DaemonDatabase[] = [];
const homes: string[] = [];

afterEach(async () => {
  for (const database of databases.splice(0)) database.close();
  await Promise.all(homes.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function makeHome(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "paseo-db-recovery-"));
  homes.push(dir);
  return dir;
}

function recordingLogger() {
  const errors: Array<Record<string, unknown>> = [];
  const logger = createTestLogger();
  return {
    errors,
    logger: Object.assign(Object.create(logger), {
      error: (details: Record<string, unknown>) => errors.push(details),
    }) as ReturnType<typeof createTestLogger>,
  };
}

const modules = [agentMessageQueueSchema];

const queued = {
  recipientId: "agent-1",
  enqueuedAt: "2026-12-06T10:00:00.000Z",
  text: "saved",
  attachments: [],
  source: null,
  unarchive: true,
  clearPendingPermissions: false,
  urgency: null,
  held: false,
} as const;

describe("opening the daemon database with recovery", () => {
  test("a host with no database file starts cleanly and quarantines nothing", async () => {
    const dir = await makeHome();
    const path = join(dir, "paseo.db");
    const opened = await openDaemonDatabaseOrQuarantine({
      path,
      modules,
      logger: createTestLogger(),
    });
    databases.push(opened.database);
    expect(opened.quarantined).toBeUndefined();
    expect(existsSync(path)).toBe(true);
    expect(readdirSync(dir).filter((name) => name.includes("corrupt"))).toEqual([]);
  });

  test("a file that is not a database is kept untouched, a new one is created and a notice says so", async () => {
    const dir = await makeHome();
    const path = join(dir, "paseo.db");
    const garbage = "this is not a sqlite file, it is some text long enough to be read";
    writeFileSync(path, garbage);
    const { errors, logger } = recordingLogger();

    const opened = await openDaemonDatabaseOrQuarantine({
      path,
      modules,
      logger,
      now: () => new Date("2026-12-06T10:00:00.000Z"),
    });
    databases.push(opened.database);

    const quarantined = opened.quarantined!;
    expect(readFileSync(quarantined.quarantinedTo, "utf8")).toBe(garbage);
    expect(quarantined.salvage).toEqual({ opened: false, tables: {} });
    expect(readFileSync(quarantined.noticePath, "utf8")).toContain(
      "Nothing in the file could be read",
    );
    expect(readFileSync(quarantined.noticePath, "utf8")).toContain(quarantined.quarantinedTo);
    expect(errors).toMatchObject([{ code: DAEMON_DATABASE_RECOVERED }]);

    // The host runs on the new database.
    const store = createSqliteAgentMessageQueueStore(opened.database);
    await expect(store.enqueue({ ...queued, id: "new" })).resolves.toMatchObject({
      status: "inserted",
    });
  });

  test("rows that can still be read are copied into the new database", async () => {
    const dir = await makeHome();
    const path = join(dir, "paseo.db");
    const original = openDaemonDatabase({ path, modules, logger: createTestLogger() });
    const originalStore = createSqliteAgentMessageQueueStore(original);
    await originalStore.enqueue({
      ...queued,
      id: "one",
      sessionMode: "plan",
      modeActor: { kind: "owner-connection" },
    });
    await originalStore.enqueue({ ...queued, id: "two", text: "second" });
    original.close();

    // The first open reports damage, as SQLite does for a corrupt file; the file itself is intact.
    let attempts = 0;
    const opened = await openDaemonDatabaseOrQuarantine({
      path,
      modules,
      logger: recordingLogger().logger,
      open: (request) => {
        if (attempts++ === 0) throw new DatabaseOpenError(request.path, { errcode: 11 });
        return openDaemonDatabase(request);
      },
    });
    databases.push(opened.database);

    expect(opened.quarantined!.salvage.opened).toBe(true);
    const restored = await createSqliteAgentMessageQueueStore(opened.database).listAll();
    expect(restored).toMatchObject([
      { id: "one", sessionMode: "plan", modeActor: { kind: "owner-connection" } },
      { id: "two", text: "second" },
    ]);
    expect(readFileSync(opened.quarantined!.noticePath, "utf8")).toContain(
      "agent_message_queue_items: 2 restored, 0 unreadable",
    );
  });

  test.each([
    ["a newer schema", (path: string) => new DatabaseSchemaTooNewError(path, "queue", 9, 2)],
    ["a locked file", (path: string) => new DatabaseOpenError(path, { errcode: 5 })],
  ])("%s is not treated as damage and is not moved", async (_name, failure) => {
    const dir = await makeHome();
    const path = join(dir, "paseo.db");
    writeFileSync(path, "keep me");
    await expect(
      openDaemonDatabaseOrQuarantine({
        path,
        modules,
        logger: createTestLogger(),
        open: (request) => {
          throw failure(request.path);
        },
      }),
    ).rejects.toThrow();
    expect(readFileSync(path, "utf8")).toBe("keep me");
    expect(readdirSync(dir)).toEqual(["paseo.db"]);
  });
});
