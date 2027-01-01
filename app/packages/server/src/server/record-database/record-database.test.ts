// Saved data safety for records kept in the daemon database. Synthetic homes only.
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
import { AgentStorage, type StoredAgentRecord } from "../agent/agent-storage.js";
import { openDaemonDatabase, type DaemonDatabase } from "../database/index.js";
import {
  createPersistedWorkspaceRecord,
  FileBackedWorkspaceRegistry,
} from "../workspace-registry.js";
import {
  backupBeforeRecordDatabase,
  createRecordDatabase,
  RECORD_BACKUP_DIRECTORY,
  recordsSchema,
} from "./index.js";

const logger = createTestLogger();

let home: string;
let agentsPath: string;
let databasePath: string;
const opened: DaemonDatabase[] = [];

beforeEach(async () => {
  home = await createTempDir("record-database-");
  agentsPath = path.join(home, "agents");
  databasePath = path.join(home, "paseo.db");
});

afterEach(async () => {
  for (const database of opened.splice(0)) database.close();
  await removeTempDir(home);
});

function openDatabase(): DaemonDatabase {
  const database = openDaemonDatabase({ path: databasePath, modules: [recordsSchema], logger });
  opened.push(database);
  return database;
}

/** This Amble: files and database. */
function current(database = openDatabase()) {
  return new AgentStorage(agentsPath, logger, {
    recordDatabase: createRecordDatabase(database, logger),
  });
}

/** An older Amble: the same storage with no database. */
function older() {
  return new AgentStorage(agentsPath, logger);
}

function agent(id: string, over: Partial<StoredAgentRecord> = {}): StoredAgentRecord {
  return {
    id,
    provider: "claude",
    cwd: path.join(home, "project"),
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    labels: {},
    metadata: {},
    lastStatus: "closed",
    title: id,
    ...over,
  };
}

/** Every field Amble adds to Paseo's record that a copy could drop. */
const AMBLE_FIELDS: Partial<StoredAgentRecord> = {
  workspaceId: "workspace-1",
  labels: { a: "b" },
  metadata: { nested: { list: [1, "two", null] } },
  crossHostLocalWorker: true,
  resumeOnStartup: true,
  background: true,
  archivedAt: "2026-12-02T00:00:00.000Z",
  archivedQueueIds: ["queued-1", "queued-2"],
  managedGoalObserved: true,
  lastSettledTurnId: "turn-9",
  config: { model: "m", managerCoordinator: true, managerContextKey: "key" },
  previousSessions: [{ provider: "codex", sessionId: "earlier", metadata: { x: 1 } }],
  persistence: { provider: "claude", sessionId: "now", nativeHandle: "native" },
};

async function filesUnder(directory: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  for (const entry of await fs.readdir(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    found[path.relative(directory, file).split(path.sep).join("/")] = await fs.readFile(
      file,
      "utf8",
    );
  }
  return found;
}

async function byId(storage: AgentStorage) {
  return (await storage.listAll()).sort((a, b) => a.id.localeCompare(b.id));
}

function rowCount(database: DaemonDatabase): number {
  return database.read((sql) => sql.get<{ n: number }>("SELECT count(*) n FROM records_agents")!.n);
}

describe("upgrading", () => {
  test("copies every record, keeping every field, without touching a file", async () => {
    const before = older();
    await before.upsert(agent("one", AMBLE_FIELDS));
    await before.upsert(agent("two"));
    const files = await filesUnder(agentsPath);

    const database = openDatabase();
    const expected = await byId(older());
    expect(await byId(current(database))).toEqual(expected);
    expect(rowCount(database)).toBe(2);
    expect(await filesUnder(agentsPath)).toEqual(files);
    // The next start reads the copies.
    expect(await byId(current(database))).toEqual(expected);
  });

  test("uses the copy only while the file is unchanged", async () => {
    await older().upsert(agent("one"));
    const database = openDatabase();
    await current(database).listAll();
    database.write((sql) =>
      sql.run("UPDATE records_agents SET content = replace(content, ?, ?)", '"one"', '"copied"'),
    );
    expect((await current(database).get("copied"))?.id).toBe("copied");

    await older().upsert(agent("one", { title: "changed" }));
    expect((await current(database).get("one"))?.title).toBe("changed");
  });

  test("reads the file when its copy cannot be parsed", async () => {
    await older().upsert(agent("one"));
    const database = openDatabase();
    await current(database).listAll();
    database.write((sql) => sql.run("UPDATE records_agents SET content = '{'"));
    expect((await current(database).get("one"))?.title).toBe("one");
  });

  test("leaves queued tasks, paired-computer permissions and remote context alone", async () => {
    const others = [".multitask/task-queue.v1.sqlite", ".manager/grants.json", "remote-context/a"];
    for (const name of others) {
      const file = path.join(agentsPath, name);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, `saved ${name}`);
    }
    await older().upsert(agent("one"));
    const before = await filesUnder(agentsPath);
    await backupBeforeRecordDatabase({ home, agentsPath, databasePath, logger });
    await current().listAll();
    expect(await filesUnder(agentsPath)).toEqual(before);
  });
});

describe("going back to an older Amble", () => {
  test("shows every chat, including those made and changed after upgrading", async () => {
    await older().upsert(agent("from-before"));
    const upgraded = current();
    await upgraded.upsert(agent("made-after", AMBLE_FIELDS));
    await upgraded.setTitle("from-before", "renamed after");
    await upgraded.upsert(agent("deleted-after"));
    await upgraded.remove("deleted-after");
    await upgraded.flush();

    expect(await byId(older())).toEqual(await byId(upgraded));
    expect((await older().listAll()).map((record) => record.title).sort()).toEqual([
      "made-after",
      "renamed after",
    ]);
  });

  test("an older Amble can still open the database", () => {
    openDatabase().close();
    const reopened = openDaemonDatabase({ path: databasePath, modules: [], logger });
    reopened.close();
  });

  test("upgrading again keeps what the older Amble added, changed and deleted", async () => {
    const database = openDatabase();
    const first = current(database);
    await first.upsert(agent("kept"));
    await first.upsert(agent("deleted-by-older"));
    await first.upsert(agent("moved"));

    const back = older();
    await back.upsert(agent("added-by-older"));
    await back.setTitle("kept", "older title");
    await back.remove("deleted-by-older");
    await back.upsert(agent("moved", { cwd: path.join(home, "elsewhere") }));

    const again = current(database);
    expect(await byId(again)).toEqual(await byId(older()));
    expect((await again.get("kept"))?.title).toBe("older title");
    expect(await again.get("deleted-by-older")).toBeNull();
    expect(rowCount(database)).toBe(3);
  });
});

describe("failures", () => {
  test("an import that stops part way is finished by the next start", async () => {
    await older().upsert(agent("one"));
    await older().upsert(agent("two"));
    const database = openDatabase();
    database.write((sql) =>
      sql.exec(
        "CREATE TRIGGER stop AFTER INSERT ON records_agents " +
          "WHEN (SELECT count(*) FROM records_agents) > 1 BEGIN SELECT RAISE(ABORT, 'stop'); END",
      ),
    );
    expect(await byId(current(database))).toHaveLength(2);
    expect(rowCount(database)).toBe(0);
    database.write((sql) => sql.exec("DROP TRIGGER stop"));
    expect(await byId(current(database))).toHaveLength(2);
    expect(rowCount(database)).toBe(2);
  });

  test("a database that stops working leaves reading and saving as before", async () => {
    await older().upsert(agent("one"));
    const database = openDatabase();
    database.close();
    const storage = current(database);
    await storage.upsert(agent("two"));
    await storage.setTitle("one", "renamed");
    expect(await byId(older())).toEqual(await byId(storage));
    expect(await byId(current(database))).toHaveLength(2);
  });

  test("a deleted or damaged database loses nothing", async () => {
    await current().upsert(agent("one", AMBLE_FIELDS));
    for (const database of opened.splice(0)) database.close();
    for (const suffix of ["", "-wal", "-shm"]) await fs.rm(databasePath + suffix, { force: true });
    expect(await byId(current())).toEqual(await byId(older()));
  });
});

describe("backup", () => {
  const backup = () => backupBeforeRecordDatabase({ home, agentsPath, databasePath, logger });

  test("copies records, workspaces and the database once", async () => {
    await older().upsert(agent("one"));
    await fs.mkdir(path.join(home, "projects"), { recursive: true });
    await fs.writeFile(path.join(home, "projects", "workspaces.v2.json"), "[]");
    const database = openDaemonDatabase({ path: databasePath, modules: [], logger });
    database.write((sql) => sql.exec("CREATE TABLE kept (n); INSERT INTO kept VALUES (7)"));
    database.close();

    expect(await backup()).toBe(true);
    const target = path.join(home, RECORD_BACKUP_DIRECTORY);
    expect(await filesUnder(path.join(target, "agents"))).toEqual(await filesUnder(agentsPath));
    expect(await fs.readFile(path.join(target, "projects", "workspaces.v2.json"), "utf8")).toBe(
      "[]",
    );
    const copy = openDaemonDatabase({
      path: path.join(target, "paseo.db"),
      modules: [],
      logger,
    });
    expect(copy.read((sql) => sql.get<{ n: number }>("SELECT n FROM kept"))).toEqual({ n: 7 });
    copy.close();

    await older().upsert(agent("later"));
    expect(await backup()).toBe(true);
    expect(Object.keys(await filesUnder(path.join(target, "agents")))).toHaveLength(1);
  });

  test("replaces what an interrupted backup left behind", async () => {
    await older().upsert(agent("one"));
    const partial = path.join(home, `${RECORD_BACKUP_DIRECTORY}.partial`);
    await fs.mkdir(partial, { recursive: true });
    await fs.writeFile(path.join(partial, "half"), "half");
    expect(await backup()).toBe(true);
    const files = await filesUnder(path.join(home, RECORD_BACKUP_DIRECTORY));
    expect(files.half).toBeUndefined();
    await expect(fs.access(partial)).rejects.toThrow();
  });

  test("reports failure and leaves no backup that looks complete", async () => {
    await fs.writeFile(path.join(home, "backups"), "not a folder");
    expect(await backup()).toBe(false);
  });
});

describe("workspaces", () => {
  const registry = (database?: DaemonDatabase) =>
    new FileBackedWorkspaceRegistry(path.join(home, "workspaces.v2.json"), logger, {
      recordDatabase: database && createRecordDatabase(database, logger),
    });
  const workspace = (id: string) =>
    createPersistedWorkspaceRecord({
      workspaceId: id,
      projectId: "project",
      cwd: path.join(home, id),
      kind: "directory",
      displayName: id,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });

  test("reads the file when the database holds only some of its workspaces", async () => {
    const database = openDatabase();
    await registry(database).upsert(workspace("one"));
    await registry(database).upsert(workspace("two"));
    database.write((sql) => sql.run("DELETE FROM records_workspaces WHERE position = 1"));
    expect(await registry(database).listAll()).toHaveLength(2);
  });

  test("older and newer Amble see the same workspaces across going back and forth", async () => {
    await registry().upsert(workspace("before"));
    const database = openDatabase();
    const upgraded = registry(database);
    await upgraded.upsert(workspace("after"));
    expect(await registry().listAll()).toEqual(await upgraded.listAll());
    expect(await registry(database).listAll()).toEqual(await upgraded.listAll());

    await registry().remove("before");
    const again = await registry(database).listAll();
    expect(again.map((record) => record.workspaceId)).toEqual(["after"]);
  });
});
